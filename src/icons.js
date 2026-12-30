// Original 24 px icon set. Paths share the same screen-space stroke.
export const paths = {
  cube: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 20V12m9-5-9 5-9-5m4.5-2.5 9 5"/>',
  height: '<path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  wind: '<path d="M2 8h10a3 3 0 1 0-3-3m-7 7h17a2.6 2.6 0 1 0-2.5-3.3M4 16h10a2.7 2.7 0 1 1-2.7 2.7"/>',
  rotate:
    '<circle cx="12" cy="12" r="8.1"/><path d="M4 6.5C-1 12 10 18 19 14.8q3.2-1.1 3-3.7M18 12l1.4 2.8-2.7 1.9M8.5 4.7q-3 5 .6 10.4m3-11.1q5 3.5 4.6 8.4"/>',
  raise:
    '<path d="M2 19 8.7 7.4l4.6 7.7 2.8-4.5L22 20H2ZM6.4 11.4l2.1 1.3 2.2-1.6M16.8 7V1.5m-2.7 2.7 2.7-2.7 2.8 2.7"/>',
  lower: '<path d="M2 8.5 5 13l3-1.5 3.5 6 3-3 2.5 1L22 8v12H2Z M12 3v8M9 8l3 3 3-3"/>',
  smooth:
    '<path d="M2 17c2.5 1 5-1 7-1.4 3.7-.9 5.5 2.9 12.5 1M2 21h20M3 11l5.7-7a2 2 0 0 1 3 0l4.9 6m-13 .8 8.6-1.6 4.4.8m-2.2-6.2 3.2 1M17.5 7l3-1.1m-2.5 4 3.5.7"/>',
  impact:
    '<path d="M20 2 8.6 6.7A7 7 0 1 0 17.2 16L22 5l-7 4.7z"/><circle cx="9.4" cy="14.6" r="3.7"/><path d="m5.2 5 4.7-2M19.3 18l1.5-3"/>',
  probe:
    '<path d="M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4"/><circle cx="12" cy="12" r="5.3"/><circle cx="12" cy="12" r="1.25"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  undo: '<path d="M9.5 5 4 10.3l5.5 5.4M5 10.3h9.5c4.4 0 6 2.1 6 5.5V19"/>',
  redo: '<path d="m14.5 5 5.5 5.3-5.5 5.4M19 10.3H9.5c-4.4 0-6 2.1-6 5.5V19"/>',
  camera:
    '<path d="m8 6 1.6-2h4.8L16 6h3.4A2.6 2.6 0 0 1 22 8.6v9a2.4 2.4 0 0 1-2.4 2.4H4.4A2.4 2.4 0 0 1 2 17.6v-9A2.6 2.6 0 0 1 4.6 6Z"/><circle cx="12" cy="13" r="4.1"/><path d="M18.4 9h.1"/>',
  save: '<path d="M4 3h12l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1Zm4 0v6h8V3M7 21v-8h10v8"/>',
  folder:
    '<path d="M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm0 3h20"/>',
  help: '<circle cx="12" cy="12" r="9.25"/><path d="M9.35 9a2.8 2.8 0 1 1 4.12 2.62c-1.12.7-1.54 1.18-1.54 2.43M12 17h.01" stroke-width="1.9"/>',
  expand: '<path d="M3.5 9V3.5H9m6 0h5.5V9m0 6v5.5H15m-6 0H3.5V15"/>',
  shrink: '<path d="M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6"/>',
  play: '<path d="M6 4a1 1 0 0 1 1.52-.85l12.26 8a1 1 0 0 1 0 1.7l-12.26 8A1 1 0 0 1 6 20Z"/>',
  spin: '<circle cx="12" cy="12" r="7.5"/><path d="M4.4 8.4C-3 11 4 15.5 12 15.5S27 11 19.6 8.4M9.5 13l2.5 2.5-2.5 2.6"/>',
  day: '<path d="M12 3a8.9 8.9 0 1 1 0 18A8.9 8.9 0 0 1 12 3Z"/><path d="M12 3v18a9 9 0 0 0 0-18Z" fill="currentColor" stroke="none"/>',
  cloud: '<path d="M6 18h12a4.2 4.2 0 0 0 .65-8.36A6.87 6.87 0 0 0 5.2 10 4.1 4.1 0 0 0 6 18Z"/>',
  clouds: '<path d="M6 18h12a4.2 4.2 0 0 0 .65-8.36A6.87 6.87 0 0 0 5.2 10 4.1 4.1 0 0 0 6 18Z"/>',
  diurnal:
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  home: '<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1v4M1 12h4m14 0h4M12 19v4"/>',
  reset: '<path d="M4 4v6h6m-6 0a8.4 8.4 0 1 1 1 6.2"/>',
  thermo:
    '<path d="M9 14V5a3 3 0 0 1 6 0v9a4.6 4.6 0 1 1-6 0ZM12 10v7m6-12h2m-2 4h1"/><circle cx="12" cy="17.3" r="1.25"/>',
  waves:
    '<path d="M2 6.3c3.4 3.6 6.7-3.6 10 0s6.6-3.6 10 0M2 12c3.4 3.6 6.7-3.6 10 0s6.6-3.6 10 0M2 17.7c3.4 3.6 6.7-3.6 10 0s6.6-3.6 10 0"/>',
  leaf: '<path d="M4.7 17.7C.1 2.8 13 8.5 20.4 2.8c2.1 16.1-7.3 19.8-15.7 14.9ZM3 21l12.4-10.9"/>',
  snow: '<path d="M12 2v20M3.35 7l17.3 10M3.35 17l17.3-10M9.3 4 12 6.7 14.7 4M9.3 20l2.7-2.7 2.7 2.7M3.8 10.4l3.7-1-1-3.7m0 12.6 1-3.7-3.7-1M17.6 5.7l-1 3.7 3.7 1m0 3.2-3.7 1 1 3.7"/>',
  droplet: '<path d="M12 2C10 5 5 10.3 5 14a7 7 0 0 0 14 0c0-3.8-5-9-7-12Zm-3.4 12a3 3 0 0 0 2.8 3.1"/>',
  rain: '<path d="M5 14a3.65 3.65 0 0 1 .38-7.27 6.6 6.6 0 0 1 12.45.07A3.8 3.8 0 0 1 19 14M9 13l-1 3m6-3-2.5 7m6-3-1 3m-10-1-.4 1"/>',
  sun: '<circle cx="12" cy="12" r="4.6"/><path d="M12 1.7V4m7.2.8-1.6 1.6m4.7 5.6H20m-.8 7.2-1.6-1.6M12 22.3V20m-7.2-.8 1.6-1.6M1.7 12H4m.8-7.2 1.6 1.6"/>',
  erosion: '<path d="M2 7h7l3-4 3 4h7M8 7c-5 6 14 3 6.5 9.4L10 21m6-14c-6 4 12 5 3 14M6 13l-2 2m2 3-1 2"/>',
  sliders:
    '<path d="M3 5h6m5 0h7M3 12h11m5 0h2M3 19h2m5 0h11"/><circle cx="11.5" cy="5" r="2"/><circle cx="16.5" cy="12" r="2"/><circle cx="7.5" cy="19" r="2"/>',
  monitor: '<path d="M2 13h5l3-9 4 16 3-10 2 3h3"/>',
  hide: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm12-2v14"/>',
  more: '<circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/>',
  shuffle:
    '<path d="M2 6h3.8c5.1 0 6.1 12 11.7 12h4m-3-3 3 3-3 3M2 18h3.5c2 0 3.5-1.7 4.5-3.3m4-5.5C15 7.6 16 6 18 6h3.5m-3-3 3 3-3 3"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  upload: '<path d="M12 15V2m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  mouse: '<rect x="5.5" y="2" width="13" height="20" rx="6.5"/><path d="M12 6v4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.4 5.6L8 16l2.4-5.6Z"/>',
  split:
    '<path d="M12 2v20m-3-17H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4m6 0h4a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"/>',
  map: '<path d="m2 5 7-2 6 3 7-2v15l-7 2-6-3-7 2ZM9 3v15m6-12v15"/>',
  eye: '<path d="M1.5 12C7 2 17 2 22.5 12 17 22 7 22 1.5 12Z"/><circle cx="12" cy="12" r="3.5"/>',
  pins: '<path d="M19 10c0 4.9-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  photo:
    '<rect x="2.5" y="4" width="19" height="16" rx="2.3"/><circle cx="9" cy="9" r="1.8"/><path d="m3 18 5-5 3.5 3 4.7-5 5.3 5"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m-6 0 6-6"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3Zm13 0c1.7 1.5 1.7 4.5 0 6m3-9c3.5 3.4 3.5 8.6 0 12"/>',
};
export function icon(key, size = 20) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[key] || '') +
    '</svg>'
  );
}
export const mark = `<svg viewBox="0 0 50 50" aria-hidden="true">
<defs><linearGradient id="logo" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#bbfff2"/><stop offset="1" stop-color="#52d6c0"/></linearGradient></defs>
<g stroke="url(#logo)" fill="none" stroke-linecap="round">
<path stroke-width="2.6" d="M9.4 31.2A16.9 16.9 0 0 1 36.5 12.5M40.7 18.4A16.9 16.9 0 0 1 14.3 38"/>
<path stroke-width="2.3" d="M10 21C-2 34.2 3.3 39.3 16 34.4S42.1 19.7 45.4 13Q48.6 6.1 38.8 9"/>
<path stroke-width="2.1" d="M11 30.9q5-11.4 13-15.7l-1.6 5.2q5.7-2.7 9.4-2.3m-16.5 12q5.8-5.8 12.2-6.7"/>
</g><path fill="#e6fffb" d="M37.8 1.4 39.2 6 44 7.5l-4.8 1.4-1.4 4.8-1.5-4.8-4.7-1.4L36.3 6Z"/></svg>`;
