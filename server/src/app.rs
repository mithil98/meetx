//! The web addresses of the server.
use std::error::Error;
use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, Path, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::set_header::SetResponseHeaderLayer;

use crate::config::Config;
use crate::secrets::{hash, new_code, new_id, new_key, read_session, same, sign_session};
use crate::store::Store;
use crate::types::{Access, JoinAnswer, Meeting, MeetingSummary, MuteSource, NewMeeting, Settings, WaitingPerson};
use crate::video::Video;
use crate::waiting::{Answer, WaitingRoom};

/// The web app, after "npm run build".
const WEB: &str = "../client/dist";

pub enum AppError {
    /// The message is safe to show to the user.
    Refused(StatusCode, &'static str),
    /// Anything unexpected. Only we see the details, in the log.
    Failed(Box<dyn Error + Send + Sync>),
}
use AppError::Refused;

const NOT_VALID: AppError = Refused(StatusCode::BAD_REQUEST, "Something in this request is not valid.");
const NOT_HOST: AppError = Refused(StatusCode::FORBIDDEN, "Only a host can do this.");

/// Lets `?` turn every other error into Failed.
impl<E: Error + Send + Sync + 'static> From<E> for AppError {
    fn from(error: E) -> Self {
        AppError::Failed(error.into())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            Refused(status, message) => (status, message),
            AppError::Failed(error) => {
                eprintln!("{error}");
                (StatusCode::BAD_GATEWAY, "The video server did not answer. Try again in a moment.")
            }
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}

type Reply<T> = Result<Json<T>, AppError>;
type Done = Result<StatusCode, AppError>;
type Body<T> = Result<Json<T>, JsonRejection>;

struct Server {
    config: Config,
    store: Store,
    video: Video,
    waiting: WaitingRoom,
}
type App = State<Arc<Server>>;

// ponytail: no request limits. Add tower_governor before putting this on the internet.
pub fn router(config: Config) -> Result<Router, Box<dyn Error>> {
    let server = Server {
        store: Store::open(&config.data_folder)?,
        video: Video::new(&config),
        waiting: WaitingRoom::default(),
        config,
    };
    let unknown = async || Refused(StatusCode::NOT_FOUND, "Unknown address.");
    let api = Router::new()
        .route("/meetings", post(create))
        .route("/meetings/{code}", get(summary).patch(change))
        .route("/meetings/{code}/join", post(join))
        .route("/meetings/{code}/requests/{id}", get(request_news).delete(stop_waiting))
        .route("/meetings/{code}/waiting", get(waiting_list).post(answer_waiting))
        .route("/meetings/{code}/mute", post(mute))
        .route("/meetings/{code}/lower-hands", post(lower_hands))
        .route("/meetings/{code}/people/{identity}/host", put(set_host))
        .route("/meetings/{code}/people/{identity}/signs", put(set_signs))
        .route("/meetings/{code}/people/{identity}", delete(remove))
        .route("/meetings/{code}/end", post(end))
        .fallback(unknown)
        .method_not_allowed_fallback(unknown)
        .layer(DefaultBodyLimit::max(20 * 1024))
        .layer(middleware::from_fn(finish))
        .with_state(Arc::new(server));

    // Every other address opens the web app. Browsers must ask for a new version each time,
    // otherwise they may show an old page after an update.
    let web = ServeDir::new(WEB).fallback(ServeFile::new(format!("{WEB}/index.html")));
    let ask_again = HeaderValue::from_static("public, max-age=0");
    let web =
        Router::new().fallback_service(web).layer(SetResponseHeaderLayer::overriding(header::CACHE_CONTROL, ask_again));
    Ok(Router::new().nest("/api", api).merge(web))
}

/// Completes a request even if the browser disconnects, for example when a host ends the meeting and closes the tab.
async fn finish(request: Request, next: Next) -> Result<Response, AppError> {
    Ok(tokio::spawn(next.run(request)).await?)
}

/// The JSON of a request, or a refusal if it does not have the right form.
fn valid<T>(body: Body<T>) -> Result<T, AppError> {
    body.map(|Json(value)| value).map_err(|_| NOT_VALID)
}

/// Refuses text that is too long.
fn limit(text: Option<&str>, max: usize) -> Result<(), AppError> {
    if text.is_some_and(|text| text.chars().count() > max) { Err(NOT_VALID) } else { Ok(()) }
}

impl Server {
    /// The person who sent this request, if they really are in this meeting.
    fn sender(&self, headers: &HeaderMap, code: &str) -> Option<String> {
        let session = headers.get(header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?;
        read_session(session, code, &self.config.api_secret)
    }

    /// For host actions: returns the host's identity, or refuses.
    fn host_only(&self, headers: &HeaderMap, code: &str) -> Result<String, AppError> {
        let meeting = self.store.find(code)?;
        self.sender(headers, code).filter(|me| meeting.is_host(me)).ok_or(NOT_HOST)
    }

    /// Changes a meeting for a host. Checks again that the sender is a host, because another host may have
    /// changed that a moment ago.
    fn change_as_host(
        &self,
        code: &str,
        me: &str,
        edit: impl FnOnce(&mut Meeting) -> Result<(), AppError>,
    ) -> Result<(), AppError> {
        self.store.change(code, |meeting| if meeting.is_host(me) { edit(meeting) } else { Err(NOT_HOST) })
    }

    /// Opens the video room and makes a pass for one person. The meeting is read only after the video server
    /// answered, because a host may change it while we wait.
    async fn let_in(&self, code: &str, identity: String, name: &str) -> Result<JoinAnswer, AppError> {
        self.video.create_room(code).await?;
        self.video.show_info(&self.store.find(code)?).await?;
        Ok(JoinAnswer::Joined {
            token: self.video.make_token(&self.store.find(code)?, &identity, name)?,
            url: self.config.livekit_url.clone(),
            session: sign_session(code, &identity, &self.config.api_secret),
            identity,
        })
    }

    /// Tells everybody in the call about new settings or hosts, and applies the new permissions.
    async fn apply(&self, code: &str) -> Result<(), AppError> {
        let present = self.video.people(code).await?;
        if present.is_empty() {
            return Ok(());
        }
        self.video.show_info(&self.store.find(code)?).await?;
        self.video.apply_permissions(&self.store.find(code)?, &present).await
    }

    async fn still_here(&self, code: &str, identity: &str) -> Result<(), AppError> {
        let here = self.video.people(code).await?.iter().any(|person| person.identity == identity);
        if here { Ok(()) } else { Err(Refused(StatusCode::NOT_FOUND, "This person already left.")) }
    }

    async fn wait(&self, code: &str, request_id: String) -> Result<JoinAnswer, AppError> {
        let people = self.video.people(code).await?;
        let meeting = self.store.find(code)?;
        let host_here = people.iter().any(|person| meeting.is_host(&person.identity));
        Ok(JoinAnswer::Waiting { request_id, host_here })
    }
}

async fn create(State(app): App) -> Result<(StatusCode, Json<NewMeeting>), AppError> {
    let host_key = new_key();
    let meeting = Meeting {
        code: new_code(),
        title: String::new(),
        host_key_hash: hash(&host_key),
        settings: Settings::default(),
        hosts: vec![],
        removed: vec![],
        signs_off: vec![],
    };
    app.store.add(&meeting)?;
    Ok((StatusCode::CREATED, Json(NewMeeting { code: meeting.code, host_key })))
}

async fn summary(State(app): App, Path(code): Path<String>) -> Reply<MeetingSummary> {
    let meeting = app.store.find(&code)?;
    let people = app.video.people(&code).await?.len();
    Ok(Json(MeetingSummary { code, title: meeting.title, access: meeting.settings.access, people }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct JoinBody {
    name: String,
    host_key: Option<String>,
    session: Option<String>,
}

async fn join(State(app): App, Path(code): Path<String>, body: Body<JoinBody>) -> Reply<JoinAnswer> {
    let JoinBody { name, host_key, session } = valid(body)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(NOT_VALID);
    }
    limit(Some(name), 60)?;
    limit(host_key.as_deref(), 200)?;
    limit(session.as_deref(), 300)?;

    // Some(identity) for a person who may walk in, None for a person who must ask.
    let walks_in = app.store.change(&code, |meeting| {
        let known = session.and_then(|session| read_session(&session, &code, &app.config.api_secret));
        let was_removed = known.as_ref().is_some_and(|known| meeting.removed.contains(known));
        // Someone who was already let in may come back, for example after a page refresh.
        let returning = known.filter(|_| !was_removed);
        let is_returning = returning.is_some();
        let identity = returning.unwrap_or_else(new_id);

        if host_key.is_some_and(|key| same(&hash(&key), &meeting.host_key_hash)) {
            if !meeting.is_host(&identity) {
                meeting.hosts.push(identity.clone());
            }
            return Ok(Some(identity));
        }
        if is_returning {
            return Ok(Some(identity));
        }
        match meeting.settings.access {
            Access::Locked => Err(Refused(StatusCode::FORBIDDEN, "The host has locked this meeting.")),
            Access::Open if !was_removed => Ok(Some(identity)),
            _ => Ok(None),
        }
    })?;

    if let Some(identity) = walks_in {
        return Ok(Json(app.let_in(&code, identity, name).await?));
    }
    let request_id = app
        .waiting
        .ask(&code, name.to_owned())
        .ok_or(Refused(StatusCode::TOO_MANY_REQUESTS, "Too many people are waiting. Try again in a minute."))?;
    Ok(Json(app.wait(&code, request_id).await?))
}

async fn request_news(State(app): App, Path((code, id)): Path<(String, String)>) -> Reply<JoinAnswer> {
    app.store.find(&code)?;
    let answer = match app.waiting.check(&code, &id) {
        None => JoinAnswer::Expired,
        Some((_, Answer::None)) => app.wait(&code, id).await?,
        Some((_, Answer::Denied)) => {
            app.waiting.forget(&code, &id);
            JoinAnswer::Denied
        }
        Some((name, Answer::Admitted)) => {
            let joined = app.let_in(&code, new_id(), &name).await?;
            // Only now, so the person can try again if the video server did not answer.
            app.waiting.forget(&code, &id);
            joined
        }
    };
    Ok(Json(answer))
}

/// The person stopped waiting. Only their own browser knows the id.
async fn stop_waiting(State(app): App, Path((code, id)): Path<(String, String)>) -> StatusCode {
    app.waiting.forget(&code, &id);
    StatusCode::NO_CONTENT
}

// Host actions

async fn waiting_list(State(app): App, Path(code): Path<String>, headers: HeaderMap) -> Reply<Vec<WaitingPerson>> {
    app.host_only(&headers, &code)?;
    Ok(Json(app.waiting.list(&code)))
}

#[derive(Deserialize)]
struct AnswerBody {
    ids: Vec<String>,
    admit: bool,
}

async fn answer_waiting(
    State(app): App,
    Path(code): Path<String>,
    headers: HeaderMap,
    body: Body<AnswerBody>,
) -> Reply<Vec<WaitingPerson>> {
    app.host_only(&headers, &code)?;
    let AnswerBody { ids, admit } = valid(body)?;
    if ids.len() > 50 {
        return Err(NOT_VALID);
    }
    app.waiting.answer(&code, admit, |id| ids.iter().any(|chosen| chosen == id));
    Ok(Json(app.waiting.list(&code)))
}

#[derive(Deserialize)]
struct ChangeBody {
    title: Option<String>,
    #[serde(default)]
    settings: SettingsChange,
}

/// Only the settings that the host changed.
#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsChange {
    access: Option<Access>,
    allow_mic: Option<bool>,
    allow_camera: Option<bool>,
    allow_screen: Option<bool>,
    allow_chat: Option<bool>,
    allow_reactions: Option<bool>,
    allow_signs: Option<bool>,
    show_signs: Option<bool>,
}

async fn change(State(app): App, Path(code): Path<String>, headers: HeaderMap, body: Body<ChangeBody>) -> Done {
    let me = app.host_only(&headers, &code)?;
    let ChangeBody { title, settings: new } = valid(body)?;
    let title = title.map(|title| title.trim().to_owned());
    limit(title.as_deref(), 80)?;

    app.change_as_host(&code, &me, |meeting| {
        if let Some(title) = title {
            meeting.title = title;
        }
        let old = &meeting.settings;
        meeting.settings = Settings {
            access: new.access.unwrap_or(old.access),
            allow_mic: new.allow_mic.unwrap_or(old.allow_mic),
            allow_camera: new.allow_camera.unwrap_or(old.allow_camera),
            allow_screen: new.allow_screen.unwrap_or(old.allow_screen),
            allow_chat: new.allow_chat.unwrap_or(old.allow_chat),
            allow_reactions: new.allow_reactions.unwrap_or(old.allow_reactions),
            allow_signs: new.allow_signs.unwrap_or(old.allow_signs),
            show_signs: new.show_signs.unwrap_or(old.show_signs),
        };
        Ok(())
    })?;
    if new.access == Some(Access::Open) {
        app.waiting.answer(&code, true, |_| true);
    }
    app.apply(&code).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct MuteBody {
    identity: Option<String>,
    source: MuteSource,
}

/// Mutes one person, or everybody except the host who asked.
async fn mute(State(app): App, Path(code): Path<String>, headers: HeaderMap, body: Body<MuteBody>) -> Done {
    let me = app.host_only(&headers, &code)?;
    let MuteBody { identity, source } = valid(body)?;
    let present = app.video.people(&code).await?;
    let targets: Vec<_> = present
        .iter()
        .filter(|person| match &identity {
            Some(identity) => person.identity == *identity,
            None => person.identity != me,
        })
        .collect();
    app.video.mute(&code, &targets, source).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct HandsBody {
    identity: Option<String>,
}

/// Lowers the hand of one person, or all hands.
async fn lower_hands(State(app): App, Path(code): Path<String>, headers: HeaderMap, body: Body<HandsBody>) -> Done {
    app.host_only(&headers, &code)?;
    let HandsBody { identity } = valid(body)?;
    let present = app.video.people(&code).await?;
    let targets: Vec<_> = present
        .iter()
        .filter(|person| person.attributes.get("hand").is_some_and(|hand| !hand.is_empty()))
        .filter(|person| identity.as_ref().is_none_or(|identity| person.identity == *identity))
        .collect();
    app.video.lower_hands(&code, &targets).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct HostBody {
    host: bool,
}

async fn set_host(
    State(app): App,
    Path((code, identity)): Path<(String, String)>,
    headers: HeaderMap,
    body: Body<HostBody>,
) -> Done {
    let me = app.host_only(&headers, &code)?;
    let HostBody { host } = valid(body)?;
    app.still_here(&code, &identity).await?;
    app.change_as_host(&code, &me, |meeting| {
        meeting.hosts.retain(|other| *other != identity);
        if host {
            meeting.hosts.push(identity);
        }
        if meeting.hosts.is_empty() {
            return Err(Refused(StatusCode::CONFLICT, "A meeting needs at least one host."));
        }
        Ok(())
    })?;
    app.apply(&code).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct SignsBody {
    allowed: bool,
}

/// Turns the sign language captions of one person off or on. Everybody's app ignores captions of people who are off.
async fn set_signs(
    State(app): App,
    Path((code, identity)): Path<(String, String)>,
    headers: HeaderMap,
    body: Body<SignsBody>,
) -> Done {
    let me = app.host_only(&headers, &code)?;
    let SignsBody { allowed } = valid(body)?;
    app.still_here(&code, &identity).await?;
    app.change_as_host(&code, &me, |meeting| {
        meeting.signs_off.retain(|other| *other != identity);
        if !allowed {
            meeting.signs_off.push(identity);
        }
        Ok(())
    })?;
    app.apply(&code).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove(State(app): App, Path((code, identity)): Path<(String, String)>, headers: HeaderMap) -> Done {
    let me = app.host_only(&headers, &code)?;
    if identity == me {
        return Err(Refused(StatusCode::BAD_REQUEST, "Use Leave to leave the meeting yourself."));
    }
    app.change_as_host(&code, &me, |meeting| {
        meeting.hosts.retain(|other| *other != identity);
        meeting.removed.push(identity.clone());
        Ok(())
    })?;
    app.video.remove(&code, &identity).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn end(State(app): App, Path(code): Path<String>, headers: HeaderMap) -> Done {
    app.host_only(&headers, &code)?;
    app.video.end_room(&code).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
#[path = "app_test.rs"]
mod tests;
