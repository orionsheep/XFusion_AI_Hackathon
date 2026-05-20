const assert = require("node:assert");

const { createFlowLayout, findLayoutIssues, rectsOverlap } = require("./layout-engine.ts");

function run() {
  const layout = createFlowLayout({
    title: "智能客服平台流程框架图",
    terms: [
      "用户接入网关",
      "多轮意图识别引擎",
      "企业知识检索服务",
      "答案生成与引用校验模块",
      "人工审核队列",
      "服务质量评估",
      "工单流转协同",
      "权限审计与日志归档",
      "模型监控告警",
      "反馈学习闭环",
      "运营数据看板",
      "持续优化发布",
    ],
  });

  assert.ok(layout.width >= 1024, "layout keeps a presentation-friendly canvas width");
  assert.ok(layout.height > 768, "layout expands vertically when there are many nodes");
  assert.equal(layout.nodes.length, 14, "layout includes input, extracted terms, and output nodes");

  const issues = findLayoutIssues(layout);
  assert.deepEqual(issues, [], `layout should not contain overlap or text-fit issues: ${issues.join("; ")}`);

  for (let i = 0; i < layout.nodes.length; i += 1) {
    for (let j = i + 1; j < layout.nodes.length; j += 1) {
      assert.equal(rectsOverlap(layout.nodes[i], layout.nodes[j], 12), false, `${layout.nodes[i].id} should not overlap ${layout.nodes[j].id}`);
    }
  }

  for (const node of layout.nodes) {
    assert.ok(node.textLines.length >= 1, `${node.id} should have wrapped text lines`);
    assert.ok(node.textBlockHeight <= node.h - 18, `${node.id} text should fit inside its node`);
  }

  const domainLayout = createFlowLayout({
    title: "足球运动流程图",
    terms: ["场地与装备检查", "热身训练", "分队与站位", "开球", "传接配合", "进攻组织", "射门得分", "防守回撤", "赛后拉伸复盘"],
    includeMetaEndpoints: false,
  });
  assert.equal(domainLayout.nodes[0].label, "场地与装备检查", "domain flows should start with the first domain step");
  assert.equal(domainLayout.nodes.at(-1).label, "赛后拉伸复盘", "domain flows should end with the last domain step");
  assert.ok(!domainLayout.nodes.some((node) => node.label === "输入描述"), "domain flows should not include generator input nodes");
  assert.ok(!domainLayout.nodes.some((node) => node.label.includes("SVG")), "domain flows should not include generator export nodes");
  assert.deepEqual(findLayoutIssues(domainLayout), [], "domain flow layout should remain collision-free");
}

run();
console.log("layout engine tests passed");
