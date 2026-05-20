pub const INDEX_HTML: &str = include_str!("static/index.html");
pub const APP_JS: &str = include_str!("static/app.js");
pub const STYLE_CSS: &str = include_str!("static/style.css");
pub const CONTROL_CENTER_HTML: &str = include_str!("static/control-center/index.html");
pub const CONTROL_CENTER_JS: &str =
    include_str!("static/control-center/assets/control_center_app.js");
pub const CONTROL_CENTER_CSS: &str = include_str!("static/control-center/assets/styles.css");
pub const CONTROL_CENTER_REACT_JS: &str =
    include_str!("static/control-center/vendor/react.development.js");
pub const CONTROL_CENTER_REACT_DOM_JS: &str =
    include_str!("static/control-center/vendor/react-dom.development.js");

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
        assert!(CONTROL_CENTER_HTML.contains("/control-center/assets/control_center_app.js"));
        assert!(CONTROL_CENTER_HTML.contains("/control-center/vendor/react.development.js"));
        assert!(CONTROL_CENTER_JS.contains("集群总览"));
        assert!(CONTROL_CENTER_JS.contains("主机列表"));
        assert!(CONTROL_CENTER_JS.contains("事件中心"));
        assert!(CONTROL_CENTER_JS.contains("指标监控"));
        assert!(CONTROL_CENTER_JS.contains("AI 问答"));
        assert!(CONTROL_CENTER_JS.contains("处置建议"));
        assert!(CONTROL_CENTER_JS.contains("远程任务"));
        assert!(CONTROL_CENTER_JS.contains("审计日志"));
        assert!(CONTROL_CENTER_JS.contains("DemoControlPanel"));
    }

    #[test]
    fn control_center_js_uses_real_controller_apis() {
        assert!(CONTROL_CENTER_JS.contains("fleet/summary"));
        assert!(CONTROL_CENTER_JS.contains("/api/control-center/live"));
        assert!(CONTROL_CENTER_JS.contains("/api/demo/explain"));
        assert!(CONTROL_CENTER_JS.contains("/api/demo/remediate-dry-run"));
        assert!(CONTROL_CENTER_JS.contains("/api/demo/generate-ai-report"));
        assert!(CONTROL_CENTER_JS.contains("/api/ai-chat"));
        assert!(CONTROL_CENTER_JS.contains("/api/ai-chat/status"));
    }

    #[test]
    fn control_center_js_contains_live_data_helpers() {
        assert!(CONTROL_CENTER_JS.contains("normalizeRole"));
        assert!(CONTROL_CENTER_JS.contains("groupHostsByRole"));
        assert!(CONTROL_CENTER_JS.contains("buildLatestMetricsByHost"));
        assert!(CONTROL_CENTER_JS.contains("calculateEventsPerMinute"));
        assert!(CONTROL_CENTER_JS.contains("latest_metrics"));
        assert!(CONTROL_CENTER_JS.contains("Agent online"));
        assert!(CONTROL_CENTER_JS.contains("\\u7B49\\u5F85 Agent"));
        assert!(CONTROL_CENTER_JS.contains("vm-web-"));
        assert!(CONTROL_CENTER_JS.contains("vm-db-"));
    }

    #[test]
    fn control_center_js_contains_ai_chat_inputs_and_menu_pages() {
        assert!(CONTROL_CENTER_JS.contains("textarea"));
        assert!(CONTROL_CENTER_JS.contains("AI 问答"));
        assert!(CONTROL_CENTER_JS.contains("AI Agent: FleetOps Agent"));
        assert!(CONTROL_CENTER_JS.contains("Agent Trace"));
        assert!(CONTROL_CENTER_JS.contains("Tool Calls"));
        assert!(CONTROL_CENTER_JS.contains("MarkdownBlock"));
        assert!(CONTROL_CENTER_JS.contains("agent-trace-live"));
        assert!(CONTROL_CENTER_JS.contains("继续追问"));
        assert!(CONTROL_CENTER_JS.contains("safety_notes"));
        assert!(CONTROL_CENTER_JS.contains("reasoning_steps_public"));
        assert!(CONTROL_CENTER_JS.contains("tool_calls"));
        assert!(CONTROL_CENTER_JS.contains("agent_mode"));
        assert!(CONTROL_CENTER_JS.contains("suggested_actions"));
        assert!(!CONTROL_CENTER_JS.contains("XFORGE_MODEL_API_KEY="));
        assert!(!CONTROL_CENTER_JS.contains("Authorization: Bearer"));
        assert!(!CONTROL_CENTER_JS.contains("key: `${page}:${dataVersion}`"));
        assert!(CONTROL_CENTER_JS.contains("key: page"));
        for page in [
            "集群总览",
            "主机列表",
            "事件中心",
            "指标监控",
            "AI 分析",
            "处置建议",
            "远程任务",
            "审计日志",
            "设置",
        ] {
            assert!(CONTROL_CENTER_JS.contains(page));
        }
    }
}
