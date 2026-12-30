// A slider in the bottom right corner for how fast the sky turns. Every visit starts at
// 1x, which is `timeLapse` in content/site.js.
(function () {
  const FASTEST = 10; // the slowest is 1x, the speed set by timeLapse

  const style = document.createElement("style");
  style.textContent = `
    #speed { display: flex; align-items: center; gap: 12px; white-space: nowrap; }
    #speed output { min-width: 3.2ch; text-align: right; color: var(--ink); }
    #speed input {
      appearance: none; -webkit-appearance: none;
      flex: 0 1 132px; min-width: 0; height: 24px; margin: 0; background: none; cursor: pointer;
    }
    #speed input::-webkit-slider-runnable-track { height: 3px; background: #5d6cae; }
    #speed input::-moz-range-track { height: 3px; background: #5d6cae; }
    #speed input::-webkit-slider-thumb {
      -webkit-appearance: none; width: 9px; height: 21px; margin-top: -9px;
      background: var(--gold); border: 0; border-radius: 0;
    }
    #speed input::-moz-range-thumb {
      width: 9px; height: 21px; background: var(--gold); border: 0; border-radius: 0;
    }
    @media (max-width: 699px) and (min-height: 480px) {
      /* on the lower row, next to the sound buttons, which are less than 100px wide. The
         list of sections is moved up to fit. */
      #speed { order: 1; flex: 1 1 calc(100% - 100px); min-width: 0; gap: 8px; }
      #index { bottom: 92px; }
    }
    @media (max-height: 479px) { #speed { display: none; } } /* no room on a sideways phone */
  `;
  document.head.append(style);

  const row = document.createElement("label");
  const slider = document.createElement("input");
  const value = document.createElement("output");
  row.id = "speed";
  slider.type = "range";
  slider.min = 0;
  slider.max = 1;
  slider.step = 0.01;
  slider.value = 0;

  // Log scale: halfway along is the square root of the fastest, about 3x.
  const update = () => {
    Sky.speed = FASTEST ** slider.value;
    value.textContent = `${Sky.speed.toFixed(1)}x`;
    slider.setAttribute("aria-valuetext", value.textContent);
  };
  slider.addEventListener("input", update);
  row.append("sky speed", slider, value);
  document.getElementById("foot").prepend(row);
  update();
})();
