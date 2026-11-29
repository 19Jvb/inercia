import { ImageResponse } from "next/og";
import { BRAND_COLOR, brandDrawing } from "@/app/brand-glyph";

// The drawing reaches 14 of its 24 grid from the centre (the round end of the lowest line), so at 60% of the side
// it stays within 35% of it: inside the 40% safe circle a maskable icon keeps when the launcher crops it.
const GLYPH_SHARE = 0.6;

// The mark in white, blue and red on the ink of the scoreboard, prerendered at build time. The whole square is
// filled: launchers cut their own shape (maskable, Apple) and the plain icons keep the same look.
export function appIcon(size: number) {
  const side = Math.round(size * GLYPH_SHARE);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BRAND_COLOR }}>
        <svg width={side} height={side} viewBox="0 0 24 24">
          {brandDrawing("white")}
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
