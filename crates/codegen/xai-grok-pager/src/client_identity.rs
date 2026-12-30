pub const PAGER_CLIENT_TYPE: &str = "S.T.A.R.K.";
pub const HEADLESS_CLIENT_TYPE: &str = "S.T.A.R.K.";

pub const PAGER_CLIENT_VERSION: &str = xai_grok_version::VERSION;

/// `User-Agent` for S.T.A.R.K.'s own HTTP clients.
pub fn client_user_agent() -> String {
    format!(
        "{}/{} ({}; {})",
        HEADLESS_CLIENT_TYPE,
        PAGER_CLIENT_VERSION,
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_user_agent_has_expected_shape() {
        let ua = client_user_agent();
        assert_eq!(
            ua,
            format!(
                "S.T.A.R.K./{} ({}; {})",
                PAGER_CLIENT_VERSION,
                std::env::consts::OS,
                std::env::consts::ARCH
            )
        );
    }
}
