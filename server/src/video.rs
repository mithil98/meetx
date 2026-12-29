//! Everything that talks to the LiveKit video server.
use std::collections::HashMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::future::join_all;
use livekit_api::access_token::{AccessToken, VideoGrants};
use livekit_api::services::ServiceError;
use livekit_api::services::room::{CreateRoomOptions, RemoveParticipantOptions, RoomClient, UpdateParticipantOptions};
use livekit_protocol::{ParticipantInfo, ParticipantPermission, TrackSource};

use crate::app::AppError;
use crate::config::Config;
use crate::types::{Meeting, MuteSource, RoomInfo, Settings};

const MAX_PEOPLE: u32 = 50;

pub struct Video {
    rooms: RoomClient,
    api_key: String,
    api_secret: String,
}

impl Video {
    pub fn new(config: &Config) -> Video {
        // "ws://..." becomes "http://...", and "wss://..." becomes "https://...".
        let address = config.livekit_internal_url.replacen("ws", "http", 1);
        Video {
            rooms: RoomClient::with_api_key(&address, &config.api_key, &config.api_secret),
            api_key: config.api_key.clone(),
            api_secret: config.api_secret.clone(),
        }
    }

    /// Creates the room if it does not exist yet.
    pub async fn create_room(&self, code: &str) -> Result<(), AppError> {
        let options = CreateRoomOptions {
            empty_timeout: 60,
            departure_timeout: 60,
            max_participants: MAX_PEOPLE,
            ..Default::default()
        };
        self.rooms.create_room(code, options).await?;
        Ok(())
    }

    /// Shows the title, settings and hosts to everybody in the call.
    pub async fn show_info(&self, meeting: &Meeting) -> Result<(), AppError> {
        let info = RoomInfo {
            title: &meeting.title,
            settings: &meeting.settings,
            hosts: &meeting.hosts,
            signs_off: &meeting.signs_off,
        };
        self.rooms.update_room_metadata(&meeting.code, &serde_json::to_string(&info)?).await?;
        Ok(())
    }

    pub async fn people(&self, code: &str) -> Result<Vec<ParticipantInfo>, AppError> {
        if !self.room_exists(code).await? {
            return Ok(vec![]);
        }
        Ok(self.rooms.list_participants(code).await?)
    }

    async fn room_exists(&self, code: &str) -> Result<bool, AppError> {
        Ok(!self.rooms.list_rooms(vec![code.to_owned()]).await?.is_empty())
    }

    pub fn make_token(&self, meeting: &Meeting, identity: &str, name: &str) -> Result<String, AppError> {
        let sources = allowed_sources(&meeting.settings, meeting.is_host(identity));
        let grants = VideoGrants {
            room: meeting.code.clone(),
            room_join: true,
            can_update_own_metadata: Some(true),
            can_subscribe: Some(true),
            can_publish: Some(!sources.is_empty()),
            can_publish_data: Some(true),
            can_publish_sources: sources.iter().map(|source| source.as_str_name().to_lowercase()).collect(),
            ..Default::default()
        };
        // The token is only needed to enter. LiveKit renews it for people who stay.
        let token = AccessToken::with_api_key(&self.api_key, &self.api_secret)
            .with_identity(identity)
            .with_name(name)
            .with_ttl(Duration::from_secs(2 * 60))
            .with_grants(grants);
        Ok(token.to_jwt()?)
    }

    /// Applies the permissions of this meeting to everybody in the call.
    pub async fn apply_permissions(&self, meeting: &Meeting, present: &[ParticipantInfo]) -> Result<(), AppError> {
        all(present.iter().map(|person| {
            let sources = allowed_sources(&meeting.settings, meeting.is_host(&person.identity));
            let permission = ParticipantPermission {
                can_subscribe: true,
                can_publish: !sources.is_empty(),
                can_publish_data: true,
                can_publish_sources: sources.into_iter().map(i32::from).collect(),
                can_update_metadata: true,
                ..Default::default()
            };
            self.update(
                &meeting.code,
                &person.identity,
                UpdateParticipantOptions { permission: Some(permission), ..Default::default() },
            )
        }))
        .await
    }

    pub async fn mute(&self, code: &str, people: &[&ParticipantInfo], source: MuteSource) -> Result<(), AppError> {
        let source = match source {
            MuteSource::Mic => TrackSource::Microphone,
            MuteSource::Camera => TrackSource::Camera,
            MuteSource::Screen => TrackSource::ScreenShare,
        };
        all(people.iter().filter_map(|person| {
            let track = person.tracks.iter().find(|track| track.source() == source && !track.muted)?;
            Some(async { self.rooms.mute_published_track(code, &person.identity, &track.sid, true).await.map(drop) })
        }))
        .await
    }

    pub async fn lower_hands(&self, code: &str, people: &[&ParticipantInfo]) -> Result<(), AppError> {
        all(people.iter().map(|person| {
            let attributes = HashMap::from([("hand".to_owned(), String::new())]);
            self.update(code, &person.identity, UpdateParticipantOptions { attributes, ..Default::default() })
        }))
        .await
    }

    async fn update(&self, code: &str, identity: &str, change: UpdateParticipantOptions) -> Result<(), ServiceError> {
        self.rooms.update_participant(code, identity, change).await.map(drop)
    }

    pub async fn remove(&self, code: &str, identity: &str) -> Result<(), AppError> {
        // Tokens made up to this second stop working, so the person cannot walk straight back in.
        // This needs "token_revocation" in livekit.yaml. The time is in seconds, like the times inside a token.
        let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() as i64;
        let options = RemoveParticipantOptions { revoke_token_ts: now + 1 };
        self.rooms.remove_participant_with_options(code, identity, options).await?;
        Ok(())
    }

    pub async fn end_room(&self, code: &str) -> Result<(), AppError> {
        if self.room_exists(code).await? {
            self.rooms.delete_room(code).await?;
        }
        Ok(())
    }
}

/// What one person may send. The video server enforces this, not only the buttons on screen.
fn allowed_sources(settings: &Settings, is_host: bool) -> Vec<TrackSource> {
    let mut sources = vec![];
    if is_host || settings.allow_mic {
        sources.push(TrackSource::Microphone);
    }
    if is_host || settings.allow_camera {
        sources.push(TrackSource::Camera);
    }
    if is_host || settings.allow_screen {
        sources.extend([TrackSource::ScreenShare, TrackSource::ScreenShareAudio]);
    }
    sources
}

/// Does everything at the same time. One failure, for example because a person just left, does not stop the others.
async fn all(actions: impl Iterator<Item = impl Future<Output = Result<(), ServiceError>>>) -> Result<(), AppError> {
    for result in join_all(actions).await {
        result?;
    }
    Ok(())
}
