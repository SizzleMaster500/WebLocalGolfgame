// clubColors.js: one colour per kind of club, like the coloured range balls at a real range,
// so you can tell on the map and out on the grass which club you hit where.
const BY_ID = {
  D: '#e8412c', '3W': '#ff8a1f', '5W': '#ffd23f', '7W': '#ffd23f',
  '3i': '#7ac943', '4i': '#7ac943', '5i': '#2fa84f', '6i': '#2fa84f',
  '7i': '#18b6c9', '8i': '#2a7bff', '9i': '#5b4bd6',
  PW: '#b455e0', SW: '#ff6fae', LW: '#ff6fae', P: '#ffffff',
};
export const clubColor = id => BY_ID[id] || '#ffffff';
export const CLUB_COLORS = BY_ID;
