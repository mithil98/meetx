//! People who asked to join and wait for the host. Kept in memory only.
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use tokio::time::Instant;

use crate::secrets::new_id;
use crate::types::WaitingPerson;

const MAX_WAITING: usize = 50;
/// The waiting browser asks every 2 seconds, but Chrome slows a hidden tab down to once a minute.
/// A person who leaves normally says so. This is for browsers that crash or lose their connection.
const GONE_AFTER: Duration = Duration::from_secs(2 * 60);

#[derive(Clone, Copy, PartialEq)]
pub enum Answer {
    None,
    Admitted,
    Denied,
}

struct Request {
    id: String,
    name: String,
    answer: Answer,
    last_seen: Instant,
}

/// The requests of each meeting, oldest first.
#[derive(Default)]
pub struct WaitingRoom {
    meetings: Mutex<HashMap<String, Vec<Request>>>,
}

impl WaitingRoom {
    /// Runs `action` on the requests of one meeting, without the people who are gone.
    fn with<T>(&self, code: &str, action: impl FnOnce(&mut Vec<Request>) -> T) -> T {
        let mut meetings = self.meetings.lock().expect("no code panics while it holds the waiting room");
        let requests = meetings.entry(code.to_owned()).or_default();
        requests.retain(|request| request.last_seen.elapsed() <= GONE_AFTER);
        let result = action(requests);
        if requests.is_empty() {
            meetings.remove(code);
        }
        result
    }

    /// Returns the request id, or None if too many people are waiting.
    pub fn ask(&self, code: &str, name: String) -> Option<String> {
        self.with(code, |requests| {
            if requests.len() >= MAX_WAITING {
                return None;
            }
            let id = new_id();
            requests.push(Request { id: id.clone(), name, answer: Answer::None, last_seen: Instant::now() });
            Some(id)
        })
    }

    /// Called each time the waiting browser asks for news. Returns the person's name and the host's answer.
    pub fn check(&self, code: &str, id: &str) -> Option<(String, Answer)> {
        self.with(code, |requests| {
            let request = requests.iter_mut().find(|request| request.id == id)?;
            request.last_seen = Instant::now();
            Some((request.name.clone(), request.answer))
        })
    }

    pub fn forget(&self, code: &str, id: &str) {
        self.with(code, |requests| requests.retain(|request| request.id != id));
    }

    pub fn list(&self, code: &str) -> Vec<WaitingPerson> {
        self.with(code, |requests| {
            let unanswered = requests.iter().filter(|request| request.answer == Answer::None);
            unanswered.map(|request| WaitingPerson { id: request.id.clone(), name: request.name.clone() }).collect()
        })
    }

    /// Answers the people that `chosen` picks, unless they already have an answer.
    pub fn answer(&self, code: &str, admit: bool, chosen: impl Fn(&str) -> bool) {
        self.with(code, |requests| {
            for request in requests.iter_mut() {
                if request.answer == Answer::None && chosen(&request.id) {
                    request.answer = if admit { Answer::Admitted } else { Answer::Denied };
                }
            }
        });
    }
}
