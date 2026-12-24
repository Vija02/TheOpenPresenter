//! Multitrack recording: every channel of an audio interface to its own file.
//!
//! All channels come from one stream and are written in step, so they stay
//! lined up with each other whatever happens.

pub mod channels;
pub mod clock;
pub mod device;
pub mod feed;
pub mod flac;
pub mod monitor;
mod pace;
pub mod session;
pub mod upload;
