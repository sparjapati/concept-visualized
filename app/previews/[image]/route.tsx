import { ImageResponse } from "next/og";
import { getConcept, PUBLISHED, TRACKS } from "@/lib/concepts";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const dynamic = "force-static";
export function generateStaticParams() {
  return [...PUBLISHED].map(slug => ({ image: slug + ".png" }));
}

export async function GET(_: Request, context: { params: Promise<{ image: string }> }) {
  const { image } = await context.params;
  const { title, track, area } = getConcept(image.replace(/\.png$/, ""));
  const index = TRACKS.findIndex(t => t.id === track);
  const accent = ["#72ebcb", "#ffbc75", "#b6ef80", "#b8abff"][index] ?? "#72ebcb";
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: "58px 70px", background: "#0c1727", color: "#f7faff" }}>
      <div style={{ display: "flex", alignItems: "center", fontSize: 34 }}>
        <div style={{ display: "flex", marginRight: 20, gap: 6, alignItems: "center" }}>
          {[24, 44, 32].map(height => <div key={height} style={{ width: 10, height, borderRadius: 5, background: accent }} />)}
        </div>
        {SITE_NAME}
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: 830 }}>
        <div style={{ fontSize: 26, color: accent, marginBottom: 18 }}>{`${TRACKS[index].title} / ${area}`}</div>
        <div style={{ fontSize: title.length > 38 ? 65 : 76, letterSpacing: -2, lineHeight: 1.1 }}>{title}</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 22, borderTop: "2px solid #354458", fontSize: 25, color: "#becce0" }}>
        <span>{new URL(SITE_URL).host}</span><span style={{ color: accent }}>Interactive explainer →</span>
      </div>
      <svg width="240" height="300" viewBox="0 0 240 300" style={{ position: "absolute", right: 46, top: 150 }}>
        <path d="M120 30 L30 150 L120 270 L210 150 Z M30 150 H210 M120 30 V270" stroke="#476077" strokeWidth="4" fill="none" />
        {[[120,30],[30,150],[120,270],[210,150],[120,150]].map(([x,y],i) =>
          <circle key={i} cx={x} cy={y} r={i === 4 ? 28 : 16} stroke={accent} strokeWidth="5" fill={i === 4 ? accent : "#0c1727"} />)}
      </svg>
    </div>,
    { width: 1200, height: 630 }
  );
}
