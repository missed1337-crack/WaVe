//! The core as a library inside the Android app, and the loopback door its page uses.

pub mod files;
pub mod gateway;
pub mod launch;

#[cfg(target_os = "android")]
mod android {
    use jni::EnvUnowned;
    use jni::objects::{JClass, JObject, JString};
    use jni::sys::jint;

    /// Starts the core once per process and answers the page's port, or -1 with the reason in the log.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_quest_nuvo_player_core_Native_start<'a>(mut env: EnvUnowned<'a>, _: JClass<'a>, context: JObject<'a>, options: JString<'a>) -> jint {
        env.with_env(|env| -> Result<jint, jni::errors::Error> {
            rustls_platform_verifier::android::init_with_env(env, context)?;
            Ok(match crate::launch::start(&options.to_string()) {
                Ok(port) => jint::from(port),
                Err(err) => {
                    eprintln!("nuvo-core: {err}");
                    crate::launch::note_failure(&err);
                    -1
                }
            })
        })
        .resolve::<jni::errors::ThrowRuntimeExAndDefault>()
    }

    /// Why the last start failed, for the start screen.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_quest_nuvo_player_core_Native_failure<'a>(mut env: EnvUnowned<'a>, _: JClass<'a>) -> JString<'a> {
        env.with_env(|env| JString::from_str(env, crate::launch::failure())).resolve::<jni::errors::ThrowRuntimeExAndDefault>()
    }
}
