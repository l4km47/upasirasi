const PLUGIN_ID = "io.github.l4km47.upasirasi";

window.__SS_RESOLVE__ = true;

let WorkflowIntegration = null;
let resolveObj = null;
let loadError = "";
try {
    WorkflowIntegration = require("./WorkflowIntegration.node");
} catch (e) {
    loadError = "WorkflowIntegration.node is missing from the plugin folder. Run the Upasirasi installer again.";
}

window.ssGetResolve = function () {
    if (resolveObj) return resolveObj;
    if (!WorkflowIntegration) { console.error(loadError); return null; }
    if (!WorkflowIntegration.Initialize(PLUGIN_ID)) { console.error("Resolve: Initialize failed"); return null; }
    resolveObj = WorkflowIntegration.GetResolve();
    return resolveObj;
};

window.addEventListener("beforeunload", function () {
    try { if (WorkflowIntegration && resolveObj) WorkflowIntegration.CleanUp(); } catch (e) {}
});
