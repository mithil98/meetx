//! Data that is stored or sent to the browser. shared/types.ts describes the same data for the browser app,
//! so change both files together.
use serde::{Deserialize, Serialize};

/// Open: anyone with the link walks in. Ask: the host lets people in. Locked: nobody new.
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    Open,
    Ask,
    Locked,
}

/// What guests may do. Hosts may always do everything.
/// "default" fills in settings that did not exist yet when a meeting was saved.
#[derive(Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub access: Access,
    pub allow_mic: bool,
    pub allow_camera: bool,
    pub allow_screen: bool,
    pub allow_chat: bool,
    pub allow_reactions: bool,
    /// Share sign language captions.
    pub allow_signs: bool,
    /// Shows sign language captions in this meeting. This one is for everybody, also for hosts.
    pub show_signs: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            access: Access::Ask,
            allow_mic: true,
            allow_camera: true,
            allow_screen: true,
            allow_chat: true,
            allow_reactions: true,
            allow_signs: true,
            show_signs: true,
        }
    }
}

/// One meeting, as it is stored in the database.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Meeting {
    pub code: String,
    pub title: String,
    pub host_key_hash: String,
    pub settings: Settings,
    /// Identities of the hosts and the people who were removed.
    pub hosts: Vec<String>,
    pub removed: Vec<String>,
    /// People whose sign language captions a host turned off.
    #[serde(default)]
    pub signs_off: Vec<String>,
}

impl Meeting {
    pub fn is_host(&self, identity: &str) -> bool {
        self.hosts.iter().any(|host| host == identity)
    }
}

/// Stored in the video room by our server. People in the call can read it but not change it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomInfo<'a> {
    pub title: &'a str,
    pub settings: &'a Settings,
    pub hosts: &'a [String],
    pub signs_off: &'a [String],
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMeeting {
    pub code: String,
    pub host_key: String,
}

#[derive(Serialize)]
pub struct MeetingSummary {
    pub code: String,
    pub title: String,
    pub access: Access,
    pub people: usize,
}

/// The answer to a person who wants to join.
#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum JoinAnswer {
    Joined {
        /// Lets the browser into the video room.
        token: String,
        url: String,
        /// Proves to our own server who this person is.
        session: String,
        identity: String,
    },
    Waiting {
        request_id: String,
        host_here: bool,
    },
    Denied,
    /// The server no longer knows the request, for example after a restart. Ask again.
    Expired,
}

#[derive(Serialize)]
pub struct WaitingPerson {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MuteSource {
    Mic,
    Camera,
    Screen,
}
