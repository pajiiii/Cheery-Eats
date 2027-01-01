<template>
  <div class="new-year" aria-hidden="true">
    <svg class="festoon" viewBox="0 0 142 80" fill="none" stroke="currentColor"
      stroke-linejoin="round" stroke-linecap="round">
      <g id="festival-wing">
        <!-- A suspended palace lantern and a trail of auspicious clouds. -->
        <path d="M83 0v16m-3-7 3-3 3 3-3 3zM83 51v6m-3 3 3-3 3 3-3 3zM83 63v11m-2-10v8m4-8v8" />
        <ellipse cx="83" cy="34" rx="21" ry="15.8" fill="#cc241e" stroke-width="1.6" />
        <ellipse cx="83" cy="34" rx="14" ry="15.8" fill="#f44420" />
        <ellipse cx="83" cy="34" rx="5.3" ry="15.8" fill="#ff6733" />
        <path d="M75 16h16v3H75zm0 33h16v3H75z" fill="currentColor" />
        <path d="M1 53h34c12 0 10-12 2-12-5 0-7 6-2 6h2M7 48h16c-9-13 11-19 14-9 0-10 17-11 15 1-1 5-8 5-8 1 0-3 3-3 4-2m-5 14h17m-41 5h28M16 43h-5M117 34h21m-27 4h19" opacity=".85" />
        <path d="m53 13 1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5zm60 31 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="currentColor" stroke="none"/>
      </g>
    </svg>
    <span>羊年</span>
    <svg class="ram" viewBox="0 0 110 94" fill="none" stroke="#ffe098"
      stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="55" cy="47" r="43" stroke-width="1" opacity=".55" />
      <path fill="#9d1317" d="M55 5 61 9Q80 10 92 30L97 47 92 64Q80 84 61 85L55 89 49 85Q30 84 18 64L13 47 18 30Q30 10 49 9Z" />
      <!-- The curled horns and ears are mirror images. -->
      <g v-for="side in [1, -1]" :key="side" :transform="side === 1 ? '' : 'translate(110 0) scale(-1 1)'">
        <path d="M44 27C39 12 14 12 7 28S8 58 21 58C32 58 39 47 34 37S18 28 16 37Q14 46 21 47Q27 48 27 42Q26 39 23 40" fill="#ae1919" stroke-width="4.5" />
        <path d="M40 31C32 15 9 21 9 38q0 12 11 15" stroke-width="1.6"/>
        <path d="M36 49Q26 48 14 65Q28 71 39 58" fill="#ffcb67"/>
        <path d="m22 63 12-7" stroke="#af231b" stroke-width="2"/>
      </g>
      <path d="M32 40Q31 55 37 64L48 75Q55 81 62 75L73 64Q79 55 78 40" fill="#fff4ca" stroke="#ffc558"/>
      <path d="M33 46C21 38 27 25 38 26Q40 17 49 20Q55 13 61 20Q70 17 72 26C83 25 89 38 77 46Q70 48 65 42Q55 52 45 42Q40 48 33 46Z" fill="#fbd478" stroke="#fff2bc"/>
      <g stroke="#94221d">
        <path d="M45 34C41 25 56 23 56 32Q56 40 50 37Q48 35 50 33M58 32Q62 24 68 31" stroke-width="2"/>
        <path d="M39 56q4-7 9-1m14 0q5-6 9 1M49 67q3 2 6-2 3 4 6 2m-6-5v3"/>
        <path fill="#94221d" d="M52 61h6l-3 3z"/>
      </g>
      <path d="M38 60h4m26 0h4" stroke="#ee7850" stroke-width="3"/>
      <path d="m51 80 4 5 4-5" fill="#ffd26d"/>
    </svg>
    <span>大吉</span>
    <svg class="festoon" viewBox="0 0 142 80" fill="none" stroke="currentColor"
      stroke-linejoin="round" stroke-linecap="round">
      <use href="#festival-wing" transform="translate(142 0) scale(-1 1)" />
    </svg>
  </div>
</template>

<style scoped>
.new-year {
  color: #ffe49a;
  display: flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  inset: 0;
  margin: auto;
  width: max-content;
  gap: 12px;
  pointer-events: none;
}
.new-year span {
  font: 31px/1 "STXingkai", "华文行楷", "STKaiti", "KaiTi", serif;
  text-shadow: 0 2px 1px #841011;
  letter-spacing: .08em;
}
.ram { width: 82px; filter: drop-shadow(0 2px 1px #71120966); }
.festoon { width: 142px; align-self: flex-start; }
@media (max-width: 1140px) {
  .festoon { width: 96px; }
  .new-year { gap: 6px; }
}
@media (max-width: 1020px) {
  .festoon { display: none; }
  .ram { width: 70px; }
  .new-year span { font-size: 26px; }
}
@media (max-width: 780px) {
  .new-year { position: static; order: -1; margin: 0; }
  .new-year span { display: none; }
  .ram { width: 52px; }
}
@media (max-width: 600px) {
  .ram { width: 44px; }
}
</style>
