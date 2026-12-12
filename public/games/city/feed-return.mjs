const params = new URLSearchParams(window.location.search);
if (
  window.parent !== window &&
  params.get("embedded") === "1" &&
  params.get("return") === "feed"
) {
  for (const link of document.querySelectorAll("[data-city-feed-exit]")) {
    link.href = "/builder-feed";
    link.textContent = "Back to Feed ↗";
    link.addEventListener("click", (event) => {
      event.preventDefault();
      // The signed-in shell checks the frame source and handles the save dialog.
      window.parent.postMessage(
        { type: "pipupath:city:return-to-feed" },
        window.location.origin,
      );
    });
  }
}
