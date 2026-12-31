import * as dobih from "./dobih.js";
import * as overpass from "./overpass.js";

// Register new source adapters here. Each exports fetchPoints(cfg) -> { points, sourceDescription }.
export const SOURCES = { dobih, overpass };
