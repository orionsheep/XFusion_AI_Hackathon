pub const INDEX_HTML: &str = include_str!("static/index.html");
pub const APP_JS: &str = include_str!("static/app.js");
pub const STYLE_CSS: &str = include_str!("static/style.css");
pub const CONTROL_CENTER_HTML: &str = include_str!("static/control-center/index.html");
pub const CONTROL_CENTER_JS: &str = include_str!("static/control-center/control_center.js");
pub const CONTROL_CENTER_CSS: &str = include_str!("static/control-center/control_center.css");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dashboard_contains_required_sections() {
        assert!(INDEX_HTML.contains("Fleet Overview"));
        assert!(INDEX_HTML.contains("Host Table"));
        assert!(INDEX_HTML.contains("Recent Events"));
        assert!(INDEX_HTML.contains("Incidents"));
        assert!(INDEX_HTML.contains("Permission Mode"));
        assert!(INDEX_HTML.contains("Deployment Templates"));
        assert!(INDEX_HTML.contains("Tasks"));
        assert!(INDEX_HTML.contains("Audit Logs"));
    }

    #[test]
    fn dashboard_js_uses_fleet_summary_api() {
        assert!(APP_JS.contains("/api/fleet/summary"));
        assert!(APP_JS.contains("/api/deployment-templates"));
    }

    #[test]
    fn control_center_contains_required_sections() {
        assert!(CONTROL_CENTER_HTML.contains("Rust SysMonitor AI Fleet Control Center"));
        assert!(CONTROL_CENTER_HTML.contains("Fleet Overview"));
        assert!(CONTROL_CENTER_HTML.contains("AI-lite Explain"));
        assert!(CONTROL_CENTER_HTML.contains("Remediation Dry-run"));
        assert!(CONTROL_CENTER_HTML.contains("Safe Fault Injection"));
    }

    #[test]
    fn control_center_js_uses_real_controller_apis() {
        assert!(CONTROL_CENTER_JS.contains("/api/fleet/summary"));
        assert!(CONTROL_CENTER_JS.contains("/api/demo/explain"));
        assert!(CONTROL_CENTER_JS.contains("/api/demo/remediate-dry-run"));
    }
}
