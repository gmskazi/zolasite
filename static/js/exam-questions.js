// The kinds of question that a timed test (exam.js) and a practice round (rounds.js) both draw: multiple choice, and
// matching. Each draws itself in `side` and gives { read, miss, settle }. `read` gives the answer so far. Only a round
// uses the other two, because a test never says what was right until the end.
(function () {
  "use strict";

  const { make } = window.Lab;
  const { NUMBERS, shuffle } = window.Exam;
  const { rich, button } = window.ExamParts;

  function choice(question, side) {
    const many = question.right.length > 1;
    const word = NUMBERS[question.right.length];
    const group = make("div", "exam-options");
    group.setAttribute("role", many ? "group" : "radiogroup");
    group.setAttribute("aria-labelledby", "exam-question exam-how");
    const how = make("p", "exam-how", "Choose " + word + ".");
    how.id = "exam-how";
    const options = shuffle([...question.right, ...question.wrong]).map(function (text) {
      const label = make("label", "exam-option");
      const input = make("input");
      Object.assign(input, { type: many ? "checkbox" : "radio", name: "exam-option", value: text });
      label.append(input, rich(make("span"), text));
      group.append(label);
      return { label, input };
    });
    side.append(how, group);
    const isRight = ({ input }) => question.right.includes(input.value);
    return {
      read: () => options.filter(({ input }) => input.checked).map(({ input }) => input.value),
      // Takes the wrong ones they chose out of the question.
      miss() {
        options.filter((one) => one.input.checked && !isRight(one)).forEach(function ({ label, input }) {
          Object.assign(input, { checked: false, disabled: true });
          label.classList.add("is-wrong");
          label.append(make("span", "visually-hidden", ", not right"));
        });
      },
      // Shows the answer, and leaves nothing to choose.
      settle() {
        options.forEach(function (one) {
          one.input.disabled = true;
          one.input.checked = isRight(one);
          one.label.classList.toggle("is-right", isRight(one));
        });
      },
    };
  }

  function match(question, side) {
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const how = make("p", "exam-how", (mouse ? "Drag each item to its place, or click the item and then its place." : "Tap an item, then tap its place.")
      + (question.extra ? " You won't need all of them." : ""));
    const board = make("div", "match");
    const pool = make("div", "match-pool");
    pool.setAttribute("role", "group");
    pool.setAttribute("aria-label", "Items to place");
    const targets = make("div", "match-targets");
    let held = null;
    let dragged = false;

    const all = question.targets.flatMap((target) => target.items).concat(question.extra || []);
    const tiles = shuffle(all).map(function (text) {
      const tile = rich(make("button", "tile"), text);
      tile.type = "button";
      tile.addEventListener("click", function () { if (!dragged) hold(held === text ? null : text); });
      drag(tile, () => text);
      pool.append(tile);
      return { text, tile };
    });
    const slots = question.targets.flatMap(function (target, at) {
      const row = make("div", "match-target");
      const list = make("div", "match-slots");
      row.append(rich(make("p", "match-name"), target.name), list);
      targets.append(row);
      return target.items.map(function () {
        const node = button("", "slot", function () {
          if (dragged) return;
          if (held) place(held, slot);
          else if (slot.text) hold(slot.text);
        });
        const slot = { node, at, name: target.name.replace(/`/g, ""), text: null };
        drag(node, () => slot.text);
        list.append(node);
        return slot;
      });
    });
    const back = button("Put it back", "btn match-back", function () { place(held, null); });
    board.append(pool, targets);
    side.append(how, board, back);

    function hold(text) {
      held = text;
      show();
    }

    // Moving on to a full place swaps the two.
    function place(text, slot) {
      const from = slots.find((one) => one.text === text);
      const moved = slot ? slot.text : null;
      if (from) from.text = moved === text ? null : moved;
      if (slot) slot.text = text;
      held = null;
      show();
      const next = tiles.find((one) => !one.tile.hidden);
      if (document.activeElement === document.body && next) next.tile.focus({ preventScroll: true });
    }

    function show() {
      const hadFocus = board.contains(document.activeElement) || document.activeElement === back;
      tiles.forEach(function (one) {
        one.tile.hidden = slots.some((slot) => slot.text === one.text);
        one.tile.setAttribute("aria-pressed", String(held === one.text));
      });
      slots.forEach(function (slot) {
        slot.node.replaceChildren();
        rich(slot.node, slot.text || (held ? "Put it here" : "Empty"));
        slot.node.classList.toggle("tile", Boolean(slot.text));
        slot.node.classList.toggle("is-open", Boolean(held) && held !== slot.text);
        slot.node.setAttribute("aria-pressed", String(Boolean(slot.text) && held === slot.text));
        slot.node.setAttribute("aria-label", slot.name + ": " + (slot.text || "empty").replace(/`/g, ""));
      });
      back.hidden = !slots.some((slot) => slot.text && slot.text === held);
      // A placed item disappears from the list, so the focus moves to the next one.
      if (hadFocus && document.activeElement && document.activeElement.hidden) {
        const next = tiles.find((one) => !one.tile.hidden) || { tile: slots[0].node };
        next.tile.focus({ preventScroll: true });
      }
    }

    // Dragging is for a mouse or pen. On a touch screen it would get in the way of scrolling.
    function drag(node, text) {
      node.addEventListener("pointerdown", function (start) {
        dragged = false;
        const carried = text();
        if (!carried || start.pointerType === "touch" || start.button) return;
        let ghost = null;
        function move(event) {
          if (!ghost) {
            if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 6) return;
            dragged = true;
            hold(carried);
            ghost = rich(make("div", "tile match-ghost"), carried);
            ghost.style.width = node.offsetWidth + "px";
            side.append(ghost);
          }
          event.preventDefault();
          ghost.style.left = event.clientX - 20 + "px";
          ghost.style.top = event.clientY - 20 + "px";
        }
        function stop(event) {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", stop);
          window.removeEventListener("pointercancel", stop);
          if (!ghost) return;
          ghost.remove();
          const under = event.type === "pointerup" && document.elementFromPoint(event.clientX, event.clientY);
          const slot = under && slots.find((one) => one.node.contains(under));
          if (slot) place(carried, slot);
          else if (under && pool.contains(under)) place(carried, null);
          else hold(null);
          // The click that follows a drag isn't a click.
          setTimeout(function () { dragged = false; }, 0);
        }
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
      });
    }

    show();
    return {
      read: () => question.targets.map((target, at) => slots.filter((slot) => slot.at === at && slot.text).map((slot) => slot.text)),
      // Puts the ones in the wrong place back in the list.
      miss() {
        held = null;
        slots.forEach(function (slot) { if (!question.targets[slot.at].items.includes(slot.text)) slot.text = null; });
        show();
      },
      // Shows the answer, and leaves nothing to move.
      settle() {
        held = null;
        question.targets.forEach((target, at) => slots.filter((slot) => slot.at === at).forEach((slot, index) => { slot.text = target.items[index]; }));
        show();
        for (const { tile } of tiles) tile.disabled = true;
        for (const { node } of slots) node.disabled = true;
        how.textContent = "This is where each one goes.";
        board.classList.add("is-settled");
      },
    };
  }

  function exhibit(question) {
    const box = make("pre", "exam-exhibit", question.exhibit.replace(/^\n|\n$/g, ""));
    box.tabIndex = 0;
    box.setAttribute("aria-label", "Exhibit");
    return box;
  }

  window.ExamQuestions = { choice, match, exhibit };
})();
