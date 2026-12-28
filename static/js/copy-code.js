// Adds a Copy button to every code block in a guide. The answers in a lab are for typing out.
(function () {
  document.querySelectorAll(".content pre:not(.lab pre)").forEach(function (pre) {
    const wrapper = document.createElement("div");
    wrapper.className = "code";
    // The wrapper takes the place of the block in its section's layout.
    if ("wide" in pre.dataset) wrapper.dataset.wide = "";
    pre.replaceWith(wrapper);
    wrapper.appendChild(pre);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = "Copy";
    wrapper.appendChild(button);

    let reset;
    function say(message) {
      button.textContent = message;
      clearTimeout(reset);
      reset = setTimeout(function () {
        button.textContent = "Copy";
      }, 2000);
    }

    button.addEventListener("click", function () {
      if (!navigator.clipboard) {
        say("Can't copy");
        return;
      }
      navigator.clipboard.writeText(pre.textContent).then(
        function () {
          say("Copied");
        },
        function () {
          say("Can't copy");
        }
      );
    });
  });
})();
