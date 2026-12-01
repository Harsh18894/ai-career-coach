import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { BRAND } from '@/lib/brand';

/* =====================================================================================
 * The link preview: what a LinkedIn post, a Reddit thread or a chat message shows for any page
 * that does not set its own. Generated at build time from the brand tokens (app/globals.css), so
 * it cannot drift from the site's colours, and it says the same thing as the homepage hero.
 *
 * The mark is the same paths as components/brand/HachiMark.tsx and app/icon.svg. The face is the
 * site's interface face, Schibsted Grotesk, read from app/_og (SIL Open Font License, OFL.txt).
 * ===================================================================================== */

export const alt = `${BRAND.name}: see where your experience can take you. Free AI career coach.`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const PAPER = '#f3f0e9';
const INK = '#15130f';
const INK_MUTED = '#5c574f';
const HACHI = '#b93a14';
const SPARK = '#ff5a36';
const BORDER = '#ddd7cc';

export default async function OpenGraphImage() {
  const font = (weight: number) => readFile(join(process.cwd(), 'app/_og', `SchibstedGrotesk-${weight}.ttf`));
  const [medium, bold] = await Promise.all([font(500), font(700)]);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: PAPER,
          padding: '64px 72px',
          fontFamily: 'Schibsted Grotesk',
          color: INK,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 24 24">
            <path d="M7.5 4V20" fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />
            <path
              d="M7.5 13C7.5 10.2 9.6 8.5 12 8.5C14.6 8.5 16.5 10.3 16.5 13V15.6"
              fill="none"
              stroke={INK}
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="16.5" cy="19.2" r="1.85" fill={SPARK} />
          </svg>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>{BRAND.name}</div>
          <div
            style={{
              marginLeft: 12,
              fontSize: 22,
              color: HACHI,
              textTransform: 'uppercase',
              letterSpacing: 3,
              fontWeight: 500,
            }}
          >
            Free AI career coach
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 720 }}>
            <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.04, letterSpacing: -2.5 }}>
              See where your experience can take you.
            </div>
            <div style={{ marginTop: 28, fontSize: 30, lineHeight: 1.35, color: INK_MUTED }}>
              Three realistic directions from your resume, and a week-by-week plan for the one you pick.
            </div>
          </div>

          {/* Three kinds of move, as in the homepage hero. */}
          <svg width="300" height="300" viewBox="0 0 300 300">
            <path d="M30 230 C 120 230, 160 70, 270 60" fill="none" stroke={BORDER} strokeWidth="6" strokeLinecap="round" />
            <path d="M30 230 C 120 230, 170 150, 270 150" fill="none" stroke={HACHI} strokeWidth="7" strokeLinecap="round" />
            <path d="M30 230 C 120 230, 180 235, 270 240" fill="none" stroke={BORDER} strokeWidth="6" strokeLinecap="round" />
            <circle cx="30" cy="230" r="12" fill={INK} />
            <circle cx="270" cy="60" r="10" fill={PAPER} stroke={INK_MUTED} strokeWidth="4" />
            <circle cx="270" cy="150" r="13" fill={SPARK} />
            <circle cx="270" cy="240" r="10" fill={PAPER} stroke={INK_MUTED} strokeWidth="4" />
          </svg>
        </div>

        <div style={{ display: 'flex', gap: 28, fontSize: 24, color: INK_MUTED }}>
          <span>Career paths</span>
          <span style={{ color: BORDER }}>·</span>
          <span>Week-by-week plan</span>
          <span style={{ color: BORDER }}>·</span>
          <span>Resume review and job match</span>
          <span style={{ color: BORDER }}>·</span>
          <span>No signup</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Schibsted Grotesk', data: medium, weight: 500, style: 'normal' },
        { name: 'Schibsted Grotesk', data: bold, weight: 700, style: 'normal' },
      ],
    }
  );
}
