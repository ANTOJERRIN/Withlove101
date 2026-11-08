/* Resolve appearance before React and styles load, using a local script for CSP. */
(function () {
  var preference = "system";
  try { preference = localStorage.getItem("withlove-theme") || "system"; } catch (_) {}
  var dark = preference === "dark" || (preference !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}());
