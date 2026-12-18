/* Output formats and the parts of each platform's interface that cover the frame (px of the output).
   The one source: reel.js draws the «safe» overlay from it, the recorders and still.mjs take sizes from it.
   Measured on the apps' own interfaces; when a platform moves its buttons, change the numbers here. */
(typeof window !== 'undefined' ? window : globalThis).MEDIA_FORMATS = {
  "vertical":  { "width": 1080, "height": 1920, "uses": ["Reels", "Shorts", "TikTok", "Stories"],
                 "safe": { "top": 230, "right": 230, "bottom": 480, "left": 0 } },
  "landscape": { "width": 1920, "height": 1080, "uses": ["YouTube", "Threads", "a site"],
                 "safe": { "top": 64, "right": 96, "bottom": 96, "left": 96 } },
  "square":    { "width": 1080, "height": 1080, "uses": ["feeds"],
                 "safe": { "top": 72, "right": 72, "bottom": 96, "left": 72 } },
  "portrait":  { "width": 1080, "height": 1350, "uses": ["feeds"],
                 "safe": { "top": 72, "right": 72, "bottom": 120, "left": 72 } }
};
