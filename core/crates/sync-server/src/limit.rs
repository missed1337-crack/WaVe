use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const TRIES: usize = 10;
const WINDOW: Duration = Duration::from_secs(10 * 60);
const MAX_KEYS: usize = 10_000;

/// Ten tries in ten minutes per address and per account name; a successful sign-in clears them.
#[derive(Default)]
pub struct Attempts {
    seen: Mutex<HashMap<String, Vec<Instant>>>,
}

impl Attempts {
    pub fn allow(&self, key: &str) -> bool {
        self.allow_at(key, Instant::now())
    }

    fn allow_at(&self, key: &str, now: Instant) -> bool {
        let mut seen = self.seen.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if seen.len() >= MAX_KEYS {
            seen.retain(|_, tries| tries.last().is_some_and(|last| now.duration_since(*last) < WINDOW));
        }
        if seen.len() >= MAX_KEYS && !seen.contains_key(key) {
            return false;
        }
        let tries = seen.entry(key.to_string()).or_default();
        tries.retain(|at| now.duration_since(*at) < WINDOW);
        if tries.len() >= TRIES {
            return false;
        }
        tries.push(now);
        true
    }

    pub fn forget(&self, key: &str) {
        self.seen.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ten_tries_then_a_wait() {
        let attempts = Attempts::default();
        let start = Instant::now();
        assert!((0..TRIES).all(|_| attempts.allow_at("a", start)));
        assert!(!attempts.allow_at("a", start));
        assert!(attempts.allow_at("b", start));
        assert!(attempts.allow_at("a", start + WINDOW));
        attempts.forget("a");
        assert!((0..TRIES).all(|_| attempts.allow_at("a", start + WINDOW)));
    }
}
