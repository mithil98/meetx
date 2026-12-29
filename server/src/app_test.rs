//! Tests of the whole server. A small web server stands in for the LiveKit video server.
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes, to_bytes};
use axum::extract::{Path, State};
use axum::http::{Request, StatusCode};
use axum::routing::post;
use livekit_protocol as proto;
use prost::Message;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::config::Config;

/// The video server. While a test holds a gate, that kind of answer waits. So a test can do two actions at once.
#[derive(Default)]
struct FakeVideo {
    people: Mutex<Vec<String>>,
    metadata: Mutex<String>,
    /// People whose update fails, as if they just left.
    leaving: Mutex<HashSet<String>>,
    updated: Mutex<Vec<proto::UpdateParticipantRequest>>,
    list_gate: tokio::sync::Mutex<()>,
    create_gate: tokio::sync::Mutex<()>,
}

async fn answer(State(fake): State<Arc<FakeVideo>>, Path(action): Path<String>, body: Bytes) -> (StatusCode, Vec<u8>) {
    let reply = match action.as_str() {
        "CreateRoom" => {
            drop(fake.create_gate.lock().await);
            proto::Room::default().encode_to_vec()
        }
        "ListRooms" => proto::ListRoomsResponse { rooms: vec![proto::Room::default()] }.encode_to_vec(),
        "ListParticipants" => {
            drop(fake.list_gate.lock().await);
            let people = fake.people.lock().unwrap().clone();
            let info = |identity| proto::ParticipantInfo { identity, ..Default::default() };
            proto::ListParticipantsResponse { participants: people.into_iter().map(info).collect() }.encode_to_vec()
        }
        "UpdateRoomMetadata" => {
            *fake.metadata.lock().unwrap() = proto::UpdateRoomMetadataRequest::decode(body).unwrap().metadata;
            proto::Room::default().encode_to_vec()
        }
        "UpdateParticipant" => {
            let update = proto::UpdateParticipantRequest::decode(body).unwrap();
            if fake.leaving.lock().unwrap().contains(&update.identity) {
                return (StatusCode::NOT_FOUND, br#"{"code":"not_found","msg":"participant does not exist"}"#.to_vec());
            }
            fake.updated.lock().unwrap().push(update);
            proto::ParticipantInfo::default().encode_to_vec()
        }
        _ => vec![],
    };
    (StatusCode::OK, reply)
}

struct Test {
    app: Router,
    video: Arc<FakeVideo>,
    /// Deleted at the end of the test.
    _data: tempfile::TempDir,
}

struct Host {
    path: String,
    identity: String,
    session: String,
}

impl Test {
    async fn new() -> Test {
        let video = Arc::new(FakeVideo::default());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("ws://{}", listener.local_addr().unwrap());
        let routes = Router::new().route("/twirp/livekit.RoomService/{action}", post(answer)).with_state(video.clone());
        tokio::spawn(async { axum::serve(listener, routes).await });

        let data = tempfile::tempdir().unwrap();
        let config = Config {
            host: String::new(),
            port: 0,
            api_key: "key".into(),
            api_secret: "secret".into(),
            livekit_url: address.clone(),
            livekit_internal_url: address,
            data_folder: data.path().to_str().unwrap().into(),
        };
        let app = super::router(config).unwrap_or_else(|error| panic!("{error}"));
        Test { app, video, _data: data }
    }

    async fn call(&self, method: &str, path: &str, body: Value, session: &str) -> (StatusCode, Value) {
        send(self.app.clone(), method, path, body, session).await
    }

    async fn new_meeting(&self) -> Host {
        let (status, meeting) = self.call("POST", "", Value::Null, "").await;
        assert_eq!(status, StatusCode::CREATED);
        let path = format!("/{}", meeting["code"].as_str().unwrap());
        let me = json!({ "name": "Priya", "hostKey": meeting["hostKey"] });
        let (_, host) = self.call("POST", &format!("{path}/join"), me, "").await;
        assert_eq!(host["status"], "joined");
        Host { path, identity: text(&host["identity"]), session: text(&host["session"]) }
    }

    async fn join(&self, host: &Host, name: &str) -> Value {
        self.call("POST", &format!("{}/join", host.path), json!({ "name": name }), "").await.1
    }
}

async fn send(app: Router, method: &str, path: &str, body: Value, session: &str) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(method)
        .uri(format!("/api/meetings{path}"))
        .header("Content-Type", "application/json")
        .header("Authorization", format!("Bearer {session}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    let answer = app.oneshot(request).await.unwrap();
    let status = answer.status();
    let bytes = to_bytes(answer.into_body(), usize::MAX).await.unwrap();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

fn text(value: &Value) -> String {
    value.as_str().unwrap().to_owned()
}

/// Makes the server believe that time passed.
async fn time_passes(time: Duration) {
    tokio::time::pause();
    tokio::time::advance(time).await;
    tokio::time::resume();
}

async fn moment() {
    tokio::time::sleep(Duration::from_millis(100)).await;
}

#[tokio::test]
async fn removing_a_person_is_not_undone_by_another_host_action_at_the_same_time() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    test.call("PATCH", &host.path, json!({ "settings": { "access": "open" } }), &host.session).await;
    let sara = test.join(&host, "Sara").await;
    let dev = test.join(&host, "Dev").await;
    *test.video.people.lock().unwrap() = vec![host.identity.clone(), text(&sara["identity"]), text(&dev["identity"])];

    let gate = test.video.list_gate.lock().await;
    let path = format!("{}/people/{}/host", host.path, text(&sara["identity"]));
    let (app, session) = (test.app.clone(), host.session.clone());
    let make_host = tokio::spawn(async move { send(app, "PUT", &path, json!({ "host": true }), &session).await });
    moment().await;
    let dev_path = format!("{}/people/{}", host.path, text(&dev["identity"]));
    assert_eq!(test.call("DELETE", &dev_path, Value::Null, &host.session).await.0, StatusCode::NO_CONTENT);
    drop(gate);
    assert_eq!(make_host.await.unwrap().0, StatusCode::NO_CONTENT);

    let again = json!({ "name": "Dev", "session": dev["session"] });
    let (_, answer) = test.call("POST", &format!("{}/join", host.path), again, "").await;
    assert_eq!(answer["status"], "waiting");
    // Sara is a host now.
    let waiting = test.call("GET", &format!("{}/waiting", host.path), Value::Null, &text(&sara["session"])).await;
    assert_eq!(waiting.1[0]["name"], "Dev");
}

#[tokio::test]
async fn somebody_who_joins_does_not_bring_back_old_settings() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    *test.video.people.lock().unwrap() = vec![host.identity.clone()];

    let gate = test.video.create_gate.lock().await;
    let (app, path) = (test.app.clone(), format!("{}/join", host.path));
    let me = json!({ "name": "Priya", "session": host.session });
    let joining = tokio::spawn(async move { send(app, "POST", &path, me, "").await });
    moment().await;
    test.call("PATCH", &host.path, json!({ "settings": { "allowChat": false } }), &host.session).await;
    drop(gate);
    assert_eq!(joining.await.unwrap().1["status"], "joined");

    let info: Value = serde_json::from_str(&test.video.metadata.lock().unwrap()).unwrap();
    assert_eq!(info["settings"]["allowChat"], false);
}

#[tokio::test]
async fn a_waiting_person_may_be_silent_for_a_minute_because_browsers_slow_down_hidden_tabs() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    let request = test.join(&host, "Arjun").await;
    let news = format!("{}/requests/{}", host.path, text(&request["requestId"]));
    time_passes(Duration::from_secs(70)).await;
    assert_eq!(test.call("GET", &news, Value::Null, "").await.1["status"], "waiting");

    // Somebody who really left disappears after a while.
    time_passes(Duration::from_secs(5 * 60)).await;
    let waiting = test.call("GET", &format!("{}/waiting", host.path), Value::Null, &host.session).await;
    assert_eq!(waiting, (StatusCode::OK, json!([])));
}

#[tokio::test]
async fn an_unknown_request_is_not_a_no_from_the_host_and_a_person_can_stop_waiting() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    let news = |id: String| format!("{}/requests/{id}", host.path);
    let waiting = format!("{}/waiting", host.path);
    assert_eq!(test.call("GET", &news("unknown".into()), Value::Null, "").await.1["status"], "expired");

    let first = test.join(&host, "Arjun").await;
    test.call("DELETE", &news(text(&first["requestId"])), Value::Null, "").await;
    assert_eq!(test.call("GET", &waiting, Value::Null, &host.session).await.1, json!([]));

    let second = test.join(&host, "Arjun").await;
    let no = json!({ "ids": [second["requestId"]], "admit": false });
    test.call("POST", &waiting, no, &host.session).await;
    assert_eq!(test.call("GET", &news(text(&second["requestId"])), Value::Null, "").await.1["status"], "denied");
}

#[tokio::test]
async fn guests_cannot_do_host_actions() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    test.call("PATCH", &host.path, json!({ "settings": { "access": "open" } }), &host.session).await;
    let guest = test.join(&host, "Sara").await;
    let other_meeting = test.new_meeting().await;

    for session in ["", &text(&guest["session"]), &other_meeting.session] {
        for (method, path, body) in [
            ("GET", "/waiting", Value::Null),
            ("POST", "/waiting", json!({ "ids": [], "admit": true })),
            ("PATCH", "", json!({ "title": "Mine" })),
            ("POST", "/mute", json!({ "source": "mic" })),
            ("POST", "/lower-hands", json!({})),
            ("PUT", "/people/somebody/host", json!({ "host": true })),
            ("PUT", "/people/somebody/signs", json!({ "allowed": false })),
            ("DELETE", "/people/somebody", Value::Null),
            ("POST", "/end", Value::Null),
        ] {
            let (status, _) = test.call(method, &format!("{}{path}", host.path), body, session).await;
            assert_eq!(status, StatusCode::FORBIDDEN, "{method} {path}");
        }
    }
}

#[tokio::test]
async fn new_permissions_reach_the_others_when_one_person_just_left() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    *test.video.people.lock().unwrap() = vec!["gone".into(), "sara".into(), "dev".into()];
    test.video.leaving.lock().unwrap().insert("gone".into());
    test.call("PATCH", &host.path, json!({ "settings": { "allowMic": false } }), &host.session).await;

    let updated = test.video.updated.lock().unwrap();
    assert_eq!(updated.iter().map(|u| u.identity.as_str()).collect::<HashSet<_>>(), HashSet::from(["sara", "dev"]));
    let allowed = &updated[0].permission.as_ref().unwrap().can_publish_sources;
    assert!(!allowed.contains(&(proto::TrackSource::Microphone as i32)));
    assert!(allowed.contains(&(proto::TrackSource::Camera as i32)));
}

#[tokio::test]
async fn a_host_controls_sign_language_captions() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    *test.video.people.lock().unwrap() = vec![host.identity.clone(), "sara".into()];
    let info = || serde_json::from_str::<Value>(&test.video.metadata.lock().unwrap()).unwrap();
    let signs = format!("{}/people/sara/signs", host.path);

    let settings = json!({ "settings": { "allowSigns": false } });
    test.call("PATCH", &host.path, settings, &host.session).await;
    assert_eq!((&info()["settings"]["allowSigns"], &info()["settings"]["showSigns"]), (&json!(false), &json!(true)));

    // Twice, but she is in the list only once.
    for _ in 0..2 {
        let (status, _) = test.call("PUT", &signs, json!({ "allowed": false }), &host.session).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
    assert_eq!(info()["signsOff"], json!(["sara"]));
    test.call("PUT", &signs, json!({ "allowed": true }), &host.session).await;
    assert_eq!(info()["signsOff"], json!([]));

    let unknown = format!("{}/people/nobody/signs", host.path);
    let (status, _) = test.call("PUT", &unknown, json!({ "allowed": false }), &host.session).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn bad_requests_get_an_answer_that_the_app_can_show() {
    let test = Test::new().await;
    let host = test.new_meeting().await;
    let join = format!("{}/join", host.path);
    for body in
        [Value::Null, json!({}), json!({ "name": "  " }), json!({ "name": "x".repeat(61) }), json!({ "name": 5 })]
    {
        assert_eq!(test.call("POST", &join, body, "").await.0, StatusCode::BAD_REQUEST);
    }
    let huge = json!({ "name": "x".repeat(30_000) });
    let (status, answer) = test.call("POST", &join, huge, "").await;
    assert_eq!((status, answer["error"].is_string()), (StatusCode::BAD_REQUEST, true));

    for (method, path) in [("GET", "/zzz-zzzz-zzz"), ("GET", "/a/b/c/d"), ("PUT", "")] {
        let (status, answer) = test.call(method, path, Value::Null, "").await;
        assert_eq!((status, answer["error"].is_string()), (StatusCode::NOT_FOUND, true), "{method} {path}");
    }
}

/// A row exactly as an earlier version saved it. Meetings must survive the update.
#[test]
fn meetings_from_an_earlier_version_still_open() {
    let data = tempfile::tempdir().unwrap();
    let folder = data.path().to_str().unwrap();
    let row = r#"{"code":"abc-defg-hij","title":"Team","hostKeyHash":"h","settings":{"access":"locked","allowMic":true,"allowCamera":true,"allowScreen":false,"allowChat":true,"allowReactions":true},"hosts":["a"],"removed":["b"]}"#;
    let store = crate::store::Store::open(folder).unwrap_or_else(|error| panic!("{error}"));
    let db = rusqlite::Connection::open(data.path().join("meetx.db")).unwrap();
    db.execute("INSERT INTO meetings VALUES ('abc-defg-hij', ?, 9999999999999)", [row]).unwrap();

    let Ok(meeting) = store.find("abc-defg-hij") else { panic!("the meeting did not open") };
    assert_eq!(meeting.title, "Team");
    assert!(!meeting.settings.allow_screen && meeting.is_host("a") && meeting.removed == ["b"]);
    // These did not exist yet.
    assert!(meeting.settings.allow_signs && meeting.settings.show_signs && meeting.signs_off.is_empty());
}
