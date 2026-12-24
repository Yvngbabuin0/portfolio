/** La proyección del mapa, común al relieve y a las líneas. Dibujo de 1600 x 1000. */
export const place = (d3) =>
  d3.geoConicEqualArea().parallels([29.5, 45.5]).rotate([96, 0]).center([0, 38.2]).scale(1190).translate([556, 520]);
