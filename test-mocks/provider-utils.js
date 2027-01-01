export function getSunTimes (date, lat, lon) {
  if (lat === 999) {
    throw new Error("sun failed");
  }
  return {
    sunrise: new Date(date.getTime() - 6 * 60 * 60 * 1000),
    sunset: new Date(date.getTime() + 6 * 60 * 60 * 1000),
    lat,
    lon
  };
}

export function isDayTime (date, sunrise, sunset) {
  return date >= sunrise && date < sunset;
}
