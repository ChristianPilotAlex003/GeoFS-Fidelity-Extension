// ==UserScript==
// @name         GFX v1.0 (Official)
// @version      1.0
// @author       Christian Pilot Alex 003
// @description  GeoFS GFX: This is an addon that uses simple shaders and resolution scaling to achieve a higher fps(frames per second) value in geofs, making your game feel smoother. It achieves almost identical image quality to native geofs while giving you a smoother gameplay experience.
// @match        https://www.geo-fs.com/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    /* =========================
       Configuration
       ========================= */

    const MODES = [
        { name: "OFF",         scale: 1.00 },
        { name: "QUALITY",     scale: 0.90 },
        { name: "BALANCED",    scale: 0.7925 },
        { name: "PERFORMANCE", scale: 0.685 }
    ];

    // Reference FOV for FOV-based name-tag scaling (degrees)
    const FOV_REFERENCE = 60;

    let currentMode  = 0;
    let currentScale = 1.0;

    let canvas = null;
    let hud    = null;
    let hudVisible = true;

    let nativeCanvasWidth  = null;
    let nativeCanvasHeight = null;

    // For Cesium label base scales
    const labelBaseScale = new WeakMap();

    /* =========================
       Render Scaler Helpers
       ========================= */

    function getRenderScale() {
        if (!canvas || !nativeCanvasHeight) return 1;
        return canvas.height / nativeCanvasHeight;
    }

    /* =========================
       WebGL Name Tag Resizer
       ========================= */

    function stabilizeLabels() {
        if (!window.geofs || !geofs.api || !geofs.api.labels) return;

        const labelsObj = geofs.api.labels;
        const labels = labelsObj._labels;
        if (!labels || !labels.length) return;

        const renderScale = getRenderScale();

        // Resolution compensation: neutralizes inflation from lowered internal resolution
        // Tweak here if you want slightly larger/smaller tags under scaling:
        //   const compensation = Math.pow(renderScale, 0.95); // softer
        //   const compensation = Math.pow(renderScale, 1.05); // stronger
        const compensation = renderScale;

        // FOV-based compensation: keeps tags perceptually consistent across FOV changes
        let fovComp = 1;
        try {
            if (geofs.api.getFOV) {
                const fov = geofs.api.getFOV();
                if (fov && isFinite(fov) && fov > 0) {
                    fovComp = FOV_REFERENCE / fov;
                }
            }
        } catch (e) {
            // If anything fails, just fall back to 1
            fovComp = 1;
        }

        for (let i = 0; i < labels.length; i++) {
            const label = labels[i];
            if (!label) continue;

            const current = label.scale;

            // Initialize base scale once per label
            if (!labelBaseScale.has(label)) {
                const base = (typeof current === "number" && current > 0) ? current : 1;
                labelBaseScale.set(label, base);
            }

            const base = labelBaseScale.get(label);

            // Final scale: original * resolution compensation * FOV compensation
            label.scale = base * compensation * fovComp;
        }
    }

    function startLabelStabilizer() {
        // Run regularly; Cesium reuses label objects and adds/removes them dynamically
        setInterval(stabilizeLabels, 150);
    }

    /* =========================
       Upscaler + Shader Unit
       ========================= */

    function findCanvas() {
        const canvases = document.getElementsByTagName("canvas");
        return canvases.length ? canvases[0] : null;
    }

    function applyPostProcessFilter() {
        if (!canvas) return;

        // Subtle sharpen/contrast to counter soft upscale
        canvas.style.filter = `
            contrast(1.12)
            saturate(1.08)
            brightness(1.00)
            drop-shadow(0 0 0.4px rgba(0,0,0,0.65))
        `;
    }

    function setCanvasResolution(scale) {
        if (!canvas || nativeCanvasWidth == null || nativeCanvasHeight == null) return;

        const w = Math.floor(nativeCanvasWidth  * scale);
        const h = Math.floor(nativeCanvasHeight * scale);

        canvas.width  = w;
        canvas.height = h;

        canvas.style.width  = window.innerWidth  + "px";
        canvas.style.height = window.innerHeight + "px";

        applyPostProcessFilter();
    }

    function resetToNativeResolution() {
        if (!canvas || nativeCanvasWidth == null || nativeCanvasHeight == null) return;

        // Nudge to force WebGL reconfig
        canvas.width  = nativeCanvasWidth  - 1;
        canvas.height = nativeCanvasHeight - 1;

        requestAnimationFrame(() => {
            canvas.width  = nativeCanvasWidth;
            canvas.height = nativeCanvasHeight;

            canvas.style.width  = window.innerWidth  + "px";
            canvas.style.height = window.innerHeight + "px";

            applyPostProcessFilter();
        });
    }

    function applyMode(index) {
        if (!canvas) return;

        currentMode  = index;
        currentScale = MODES[index].scale;

        if (currentScale === 1.0) {
            resetToNativeResolution();
        } else {
            setCanvasResolution(currentScale);
        }

        updateHUD();
        console.log(`[GFX] Mode: ${MODES[index].name} (scale=${currentScale})`);
    }

    /* =========================
       HUD + INPUT
       ========================= */

    function updateHUD() {
        if (!hud) return;
        hud.textContent = `GFX: ${MODES[currentMode].name}`;
        hud.style.display = hudVisible ? "block" : "none";
    }

    function cycleMode() {
        let next = currentMode + 1;
        if (next >= MODES.length) next = 0;
        applyMode(next);
    }

    function onKey(e) {
        if (e.key === ".") {
            hudVisible = !hudVisible;
            updateHUD();
            return;
        }

        if (!e.shiftKey) return;

        switch (e.key) {
            case "0": applyMode(0); break;
            case "1": applyMode(1); break;
            case "2": applyMode(2); break;
            case "3": applyMode(3); break;
        }
    }

    function createHUD() {
        hud = document.createElement("div");
        hud.style.position = "fixed";
        hud.style.top = "64px";
        hud.style.left = "12px";
        hud.style.padding = "6px 10px";
        hud.style.fontSize = "12px";
        hud.style.fontFamily = "system-ui, sans-serif";
        hud.style.color = "#fff";
        hud.style.background = "rgba(0,0,0,0.45)";
        hud.style.borderRadius = "6px";
        hud.style.zIndex = "9999";
        hud.style.cursor = "pointer";
        hud.style.userSelect = "none";
        hud.style.backdropFilter = "blur(4px)";
        hud.title = "Click to cycle GFX modes";

        hud.addEventListener("click", cycleMode);
        document.body.appendChild(hud);
        updateHUD();
    }

    /* =========================
       INIT
       ========================= */

    function init() {
        canvas = findCanvas();
        if (!canvas) {
            setTimeout(init, 1000);
            return;
        }

        nativeCanvasWidth  = canvas.width;
        nativeCanvasHeight = canvas.height;

        canvas.style.imageRendering = "auto";

        applyPostProcessFilter();
        createHUD();
        startLabelStabilizer();

        window.addEventListener("keydown", onKey);

        window.addEventListener("resize", () => {
            if (!canvas) return;

            if (currentScale === 1.0) {
                resetToNativeResolution();
            } else {
                setCanvasResolution(currentScale);
            }
        });

        console.log("[GFX] v1.0 Official Loaded");
    }

    init();
})();
