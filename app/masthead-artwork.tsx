export type MastheadTheme = "events" | "news" | "pantheon" | "partners" | "about";

export function MastheadArtwork({ theme }: { theme: MastheadTheme }) {
  return (
    <svg
      className="page-masthead-art"
      viewBox="0 0 1800 120"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <g id={`masthead-scene-${theme}`}>
          {theme === "events" && (
            <>
              <path fill="#210d10" d="m740 0 360 0-210 360H530ZM1320 0h300l-210 360h-300Z" />
              <g fill="none" stroke="#8e292c" strokeWidth="2">
                <path d="M750 42h98v67h96v71h112M750 176h98v-67M750 244h98v67h96V180M750 378h98v-67" />
                <path d="M1460-25h-98v67h-96v138h-112M1460 109h-98V42M1460 244h-98v67h-96V180M1460 378h-98v-67" />
                <path stroke="#d03938" d="m1105 128 52 52-52 52-52-52Z" />
                <path stroke="#5a2228" d="m1105 105 75 75-75 75-75-75Z" />
              </g>
              <g fill="#d03b3d">
                <circle cx="944" cy="180" r="5" />
                <circle cx="1266" cy="180" r="5" />
                <path d="m1105 168 12 12-12 12-12-12Z" />
              </g>
              <g stroke="#562125" fill="none">
                <path d="M610 0 400 360M650 0 440 360M1710 0l-210 360M1750 0l-210 360" />
                <path strokeDasharray="3 12" d="M530 32h1110M425 328h1110" />
              </g>
            </>
          )}
          {theme === "news" && (
            <>
              <g fill="#180c0f" stroke="#6b252d" strokeWidth="2" transform="rotate(-12 1090 180)">
                <path d="M785-40h282v402H785Z" />
                <path d="M826 1h200v104H826Z" />
                <path
                  stroke="#af353d"
                  d="M826 136h200M826 152h166M826 192h90M826 209h90M826 226h90M938 192h88M938 209h88M938 226h88M826 270h200M826 287h170"
                />
                <path fill="#35121a" stroke="none" d="m834 95 51-50 31 24 39-35 63 61Z" />
              </g>
              <g fill="none" stroke="#862b37" strokeWidth="2">
                <circle cx="1265" cy="178" r="57" />
                <circle cx="1265" cy="178" r="94" />
                <circle cx="1265" cy="178" r="132" />
                <circle cx="1265" cy="178" r="172" />
                <path
                  stroke="#d03c4a"
                  strokeWidth="3"
                  d="M1227 211v-66m18 81v-96m20 72v-49m20 77V126m20 86v-67"
                />
              </g>
              <path
                stroke="#65232d"
                fill="none"
                d="M1438 178h210m-85-6v12m28-12v12m28-12v12M603 87h90m-45-45v90"
              />
              <path stroke="#482027" strokeDasharray="2 10" d="M560 298h1150" />
            </>
          )}
          {theme === "pantheon" && (
            <>
              <path fill="#26110e" d="m1120-30 250 120v250H870V90Z" />
              <path
                fill="none"
                stroke="#8b3e2c"
                strokeWidth="2"
                d="m1120-10 223 109v225H897V99ZM1120 16l195 96v184H925V112Z"
              />
              <g fill="#341610" stroke="#c4653e" strokeWidth="2.5">
                <path d="M1048 70h144v68c0 55-33 90-72 90s-72-35-72-90Z" />
                <path
                  fill="none"
                  d="M1048 91h-44v28c0 46 18 65 61 65m127-93h44v28c0 46-18 65-61 65M1120 229v41m-42 0h84v18h-84Z"
                />
                <path
                  fill="#c4653e"
                  stroke="none"
                  d="m1120 105 9 18 20 3-15 14 4 20-18-10-18 10 4-20-15-14 20-3Z"
                />
              </g>
              <g fill="none" stroke="#813c2b" strokeWidth="2">
                <path d="M1038 291c-98-46-122-120-99-197m-2 92-43-21m50 53-44-10m58 39-41-2m66 27-37 8m-4-130-22-36m17 3-8-38M1202 291c98-46 122-120 99-197m2 92 43-21m-50 53 44-10m-58 39 41-2m-66 27 37 8m4-130 22-36m-17 3 8-38" />
                <path d="M1005 313h230m-204 13h178" />
              </g>
              <g fill="#bf6740">
                <path d="m776 77 5 9 10 2-8 7 2 11-9-5-10 5 2-11-8-7 11-2ZM1461 259l4 7 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1Z" />
              </g>
            </>
          )}
          {theme === "partners" && (
            <>
              <path
                fill="#200d10"
                d="m1040-40 190 110v220l-190 110-190-110V70ZM1420-40l190 110v220l-190 110-190-110V70Z"
              />
              <g fill="none" stroke="#9b2f35" strokeWidth="2">
                <path d="m1040 24 135 78v156l-135 78-135-78V102ZM1420 24l135 78v156l-135 78-135-78V102Z" />
                <path
                  stroke="#d63b3d"
                  strokeWidth="6"
                  d="m1095 112-58 34c-29 17-29 51 0 68l58 34c29 17 58 0 58-34v-12m22-90 58 34c29 17 29 51 0 68l-58 34c-29 17-58 0-58-34v-12"
                />
                <path d="M714 102h120l72 78m-226 78h153l73-78m380 0h104m0 0 64-78h126m-190 78 64 78h126" />
              </g>
              <g fill="#cd3c3e">
                <circle cx="905" cy="180" r="5" />
                <circle cx="1285" cy="180" r="5" />
                <circle cx="714" cy="102" r="4" />
                <circle cx="680" cy="258" r="4" />
              </g>
              <g stroke="#562028" strokeDasharray="3 12">
                <path d="M745 36h850M745 324h850" />
              </g>
              <path fill="none" stroke="#482029" d="M1230 12v64m0 209v64M1218 44h24m-24 274h24" />
            </>
          )}
          {theme === "about" && (
            <>
              <circle cx="1170" cy="134" r="113" fill="#581c1d" />
              <circle cx="1170" cy="134" r="132" fill="none" stroke="#7b2b2a" />
              <path
                fill="#251214"
                d="m550 360 221-174 112 76 110-80 170 178Zm380 0 240-174 130 101 128-167 254 240Z"
              />
              <path
                fill="#120b0d"
                d="m610 360 220-110 191 110Zm410 0 167-119 101 64 158-81 205 136Z"
              />
              <g fill="#9d3430">
                <path d="m1038 71 14 25c77 20 157 20 234 0l14-25c-90 19-172 19-262 0Z" />
                <path d="M1063 113h212v13h-212ZM1081 97h15l-6 204h-18Zm159 0h15l9 204h-18Z" />
              </g>
              <path fill="none" stroke="#7b2b2a" d="M1083 304h-65m244 0h65M642 327h898" />
              <g fill="#a74337">
                <circle cx="779" cy="327" r="3" />
                <circle cx="935" cy="327" r="3" />
                <circle cx="1091" cy="327" r="3" />
                <circle cx="1247" cy="327" r="3" />
              </g>
              <path
                fill="none"
                stroke="#542022"
                strokeDasharray="2 12"
                d="M690 35h250M1410 290h205"
              />
            </>
          )}
        </g>
      </defs>
      {[-115, 245, 605, 965, 1325].map((offset) => (
        <use
          key={offset}
          href={`#masthead-scene-${theme}`}
          transform={`translate(${offset} 12) scale(0.27)`}
        />
      ))}
    </svg>
  );
}
