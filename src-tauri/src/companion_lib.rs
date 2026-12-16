// The original assistant remains available only through an explicit legacy build.
#[cfg(feature = "legacy-assistant")]
include!("lib.rs");

#[cfg(not(feature = "legacy-assistant"))]
mod companion;
#[cfg(not(feature = "legacy-assistant"))]
mod local_ai;
#[cfg(not(feature = "legacy-assistant"))]
mod ai_tools;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_brain;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_data;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_media;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_platform;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_runtime;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_updates;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_music;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_sync;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_sync_transport;
#[cfg(not(feature = "legacy-assistant"))]
mod files;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_social;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_chat;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_visual;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_comfy;
mod companion_dsh;
mod companion_llm;
#[cfg(not(feature = "legacy-assistant"))]
mod companion_history;
#[cfg(not(feature = "legacy-assistant"))]
pub use companion::run;
