<template>
  <svg viewBox="0 0 460 250" fill="none" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <!-- 祥云与远山 -->
    <circle cx="336" cy="81" r="51" fill="#ffcd54" />
    <g stroke="#de9d32" stroke-width="2" fill="#fff9e7">
      <path d="M25 48h70a9 9 0 0 0 0-18h-6a16 16 0 0 0-31-1 11 11 0 0 0-14 9H12" />
      <path d="M32 42h36a8 8 0 1 0-8-8m16 13h40M365 97h-44a10 10 0 0 1 0-20h7a18 18 0 0 1 35-5 12 12 0 0 1 16 11h16" />
      <path fill="none" d="M411 90h-58a10 10 0 1 1 9-14m-47 28h39" />
    </g>
    <path fill="#ffe2a1" d="M15 183c63-35 74-120 127-64s67 27 92 12 39 37 84-13 50 35 127 39v61H15z" />
    <g stroke="#d99b3b" stroke-width="1.65">
      <path d="M14 178q48-72 86-41m191 9c52-2 52-70 94-28q32 32 61 23" />
      <path fill="#ffd073" d="M14 195q26 0 60-24t76 7l138 26c85-5 91-105 158-37v51H14z" />
      <path v-for="i in 4" :key="'ridge-' + i" :transform="'translate(0 ' + i * 7 + ')'"
        stroke="#fff1bd" d="M315 201c59-12 76-107 131-36M15 195q26 0 60-24t76 7" />
      <path d="M11 218h438m-17 9h-23M32 227h34" />
    </g>
    <ellipse cx="230" cy="231" rx="165" ry="8" fill="#e6a33a" opacity=".52" />

    <!-- 宫灯 -->
    <g transform="translate(416 48)" stroke-width="2.2" stroke="#9b2719">
      <path d="M0-45v23m0 44v16" />
      <path stroke="#dd3822" d="M-2 42l-2 19m4-19v22m2-22 2 19" />
      <circle cy="38" r="4" fill="#ffc744" />
      <ellipse rx="27" ry="22" fill="#e3422d" />
      <ellipse rx="18" ry="22" stroke="#ffc744" fill="#d83020" />
      <ellipse rx="7" ry="22" stroke="#ffc744" />
      <rect x="-12" y="-26" width="24" height="6" rx="2" fill="#ffc744" />
      <rect x="-12" y="20" width="24" height="6" rx="2" fill="#ffc744" />
    </g>
    <path fill="#e4971e" d="m185 24 3 9 9 3-9 3-3 9-3-9-9-3 9-3zm181 110 2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />

    <g stroke="#55231b" stroke-width="3.4">
      <!-- Wheels and front fork -->
      <g v-for="x in [146, 314]" :key="x" :transform="'translate(' + x + ' 196)'">
        <circle r="34" fill="#472922" />
        <circle r="23" fill="#fffbee" />
        <circle r="15" fill="#ffc744" stroke-width="2.5" />
        <path d="M-26 9a28 28 0 0 0 15 17" stroke="#945142" stroke-width="2" />
        <circle r="5" fill="#fffbee" stroke-width="2.5" />
      </g>
      <path d="m284 145 25 54a6 6 0 0 0 11-5l-24-54" fill="#ffe9b2" />
      <path fill="#e3422d" d="M270 184c5-38 65-53 86-7-16-4-28-6-41-5q-23 1-45 12z" />
      <path d="M298 158q17-8 33 0" stroke="#ffb451" />

      <!-- Rear carrier and insulated box -->
      <rect x="84" y="125" width="100" height="9" rx="4.5" fill="#fffbee" />
      <rect x="88" y="61" width="85" height="64" rx="9" fill="#ffc744" />
      <path d="M165 72v38q0 7-8 7H96" stroke="#ffa82c" stroke-width="6" />
      <rect x="85" y="53" width="91" height="16" rx="6" fill="#e3422d" />
      <path d="M94 59h41" stroke="#ffbe56" />
      <!-- 卷角小羊 -->
      <g transform="translate(130 97)" stroke-width="2.4">
        <g v-for="side in [-1, 1]" :key="side" :transform="'scale(' + side + ' 1)'">
          <path d="M12 4q7-6 18-1-3 12-16 7" fill="#fff7db" />
          <path d="M9-11c7-16 30-9 23 8-4 10-18 8-18-2" fill="#c84b24" />
          <path d="M16-11c6-9 16 0 10 6-3 3-7 0-5-3" stroke="#ffdc7c" fill="none" />
        </g>
        <path d="M-16-6c-4 29 36 29 32 0" fill="#fff4ce" />
        <path fill="#fffef7" d="M-12-15a8 8 0 0 1 6-5 8 8 0 0 1 13 0 8 8 0 0 1 7 5C24-12 19 2 9-3Q5 2 0-2q-5 4-10-1c-10 5-14-10-2-12Z" />
        <path d="M-7 3v1M7 3v1m-9 3q2 3 4 0" />
        <path d="M-11 7h2M9 7h2" stroke="#ff8b68" stroke-width="3" />
      </g>

      <!-- Body, saddle and side panel -->
      <path d="M197 174h80l-11 18h-76z" fill="#82352c" />
      <path d="M104 136h19v17h-19a7 7 0 0 1-7-7v-3a7 7 0 0 1 7-7z" fill="#ffac30" />
      <path fill="#b92320" d="M102 173q2-31 28-39l44-10h44q-9 11-4 29 4 13 19 13h17q24 0 20-26l-11-52 13-4q30 29 36 63-19 4-28 22l-9 13h-76q-35-8-93-9z" />
      <path d="M209 172h44q16 0 23-13m-1-57q17 22 20 34" stroke="#ffc744" stroke-width="4" />
      <path d="M93 180q0-40 59-40 46 0 53 42l-99 2q-13 0-13-4z" fill="#e3422d" />
      <path d="M103 169q6-16 33-20m7-1h5" stroke="#ffcb65" stroke-width="4" />
      <path d="M167 157h15m-13 8h17" stroke-width="2.75" />
      <rect x="125" y="187" width="74" height="18" rx="9" fill="#fef8de" />
      <path d="M137 196h23m9 0h4" stroke-width="2.5" />
      <path fill="#69362a" d="M170 122q0-14 11-14l35 1q9 0 11 9l1 4q0 5-7 5h-44q-7 0-7-5z" />
      <path d="M179 115h26" stroke="#bf7152" stroke-width="3" />

      <!-- Mirror, handlebars and headlamp -->
      <path d="m260 76-10-26-10-6" />
      <ellipse cx="233" cy="39" rx="12" ry="8" transform="rotate(30 233 39)" fill="#fff9da" />
      <path d="M241 81h21" stroke-width="7" />
      <path d="m237 88-12 5" stroke-width="3" />
      <rect x="213" y="75" width="31" height="11" rx="5.5" fill="#793729" />
      <path d="M257 89a12 12 0 0 1 0-21l24-4v29z" fill="#e3422d" />
      <ellipse cx="281" cy="78.5" rx="7" ry="14.5" fill="#ffdb66" />
      <path d="M281 72v8" stroke="#fff8cf" stroke-width="3" />
    </g>
    <path stroke="#c44724" stroke-width="3.5" d="M30 77h44M47 90h20M13 90h18m26 53h26m-17 12h13" />
    <path stroke="#dc6a19" stroke-width="3" d="m297 67 7-5m-6 16h10m-11 11 8 4" />
  </svg>
</template>
