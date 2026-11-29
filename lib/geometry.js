// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Pure geometry helpers. No gi:// or resource:// imports.
//
// Clutter's ClutterOffscreenEffect does not render into a texture that is
// exactly the actor's size. It uses the actor's paint volume (which includes
// children painting outside it), padded and rounded so the texture size stays
// stable. The shader needs to know where that texture sits so it can turn a
// texture coordinate back into a stage position.
//
// These functions mirror Mutter 50.1:
//   clutter/clutter/clutter-actor-box.c   _clutter_actor_box_enlarge_for_effects()
//   clutter/clutter/clutter-offscreen-effect.c  clutter_offscreen_effect_pre_paint()
// If Mutter changes that code, the debug outlines will show it.

// CLUTTER_NEARBYINT from clutter-private.h: round half away from zero.
const nearbyint = x => Math.trunc(x < 0 ? x - 0.5 : x + 0.5);

/**
 * @param {{x1: number, y1: number, x2: number, y2: number}} box
 * @returns {{x1: number, y1: number, x2: number, y2: number}}
 */
export function enlargeForEffects(box) {
    const {x1, y1, x2, y2} = box;
    if ((x2 - x1) * (y2 - y1) === 0)
        return {x1, y1, x2, y2};
    const width = nearbyint(x2 - x1);
    const height = nearbyint(y2 - y1);
    const nx2 = Math.ceil(x2 + 0.75);
    const ny2 = Math.ceil(y2 + 0.75);
    return {x1: nx2 - width - 3, y1: ny2 - height - 3, x2: nx2, y2: ny2};
}

/**
 * Where the offscreen texture sits, in the actor's own coordinates
 * (logical pixels).
 *
 * @param {?{x1, y1, x2, y2}} volumeBox - bounding box of the actor's paint
 *   volume in its own coordinates, or null if Clutter has no paint volume
 * @param {?{x1, y1, x2, y2}} allocationBox - the actor's allocation, in its
 *   parent's coordinates; used only when there is no paint volume
 * @returns {?{x: number, y: number, width: number, height: number}} null when
 *   the effect would paint nothing
 */
export function offscreenTextureRect(volumeBox, allocationBox) {
    let box, offsetX, offsetY;
    if (volumeBox) {
        box = enlargeForEffects(volumeBox);
        offsetX = Math.trunc(box.x1);
        offsetY = Math.trunc(box.y1);
    } else if (allocationBox) {
        box = enlargeForEffects(allocationBox);
        offsetX = Math.trunc(box.x1 - allocationBox.x1);
        offsetY = Math.trunc(box.y1 - allocationBox.y1);
    } else {
        return null;
    }
    const width = box.x2 - box.x1;
    const height = box.y2 - box.y1;
    if (width <= 0 || height <= 0)
        return null;
    return {x: offsetX, y: offsetY, width, height};
}
