/**
 * BLOBs and large objects: one photo-sharing app holding its photos two ways, as a BLOB column in
 * the photos table or in object storage with only a key in the row, and four everyday operations
 * run against each (which components the bytes cross, and how many). Plus the frames of a
 * pre-signed-URL, two-phase upload and the ways it fails. Pure: the page reads what these return.
 */

export const PLACES = ["row", "object"] as const;
export type Place = (typeof PLACES)[number];

export const OPS = ["list", "upload", "download", "backup"] as const;
export type Op = (typeof OPS)[number];

/** The components a byte can cross. */
export type Node = "client" | "app" | "db" | "replicas" | "backup" | "storage" | "cdn";

/** Decimal units, as storage and network vendors count them. */
export const KB = 1000;
export const MB = 1000 * KB;
export const GB = 1000 * MB;

/** One photo, and the row's own fields (owner, title, key, size, type, status). */
export const PHOTO_BYTES = 2 * MB;
export const ROW_BYTES = 200;
/** Photos in the table, rows on the list page, viewers of one popular photo, read replicas. */
export const PHOTOS = 100_000;
export const LIST_ROWS = 20;
export const VIEWERS = 1_000;
export const REPLICAS = 2;
/** Asking for a signed URL and confirming the upload: two small requests and responses. */
export const HANDSHAKE_BYTES = 1 * KB;
/** An assumed restore rate, for turning backup size into time. */
export const RESTORE_BYTES_PER_SEC = 100 * MB;

export type Hop = { from: Node; to: Node; bytes: number; what: string };

/** fits: the placement suits the operation. costly: it works, at a cost the caption names. */
export type Fit = "fits" | "costly";

export type OpResult = {
  /** The statement or requests that do it. */
  request: string;
  /** Every leg the bytes travel, in order. */
  hops: Hop[];
  /** Bytes that pass through the database, its replicas or its backup. */
  dbBytes: number;
  /** Bytes that pass through your app servers. */
  appBytes: number;
  /** Seconds to restore the backup, for the backup operation. */
  restoreSeconds?: number;
  fit: Fit;
  caption: string;
};

const DB_SIDE: Node[] = ["db", "replicas", "backup"];

function totals(hops: Hop[]) {
  const sum = (on: (n: Node) => boolean) => hops.filter((h) => on(h.from) || on(h.to)).reduce((s, h) => s + h.bytes, 0);
  return { dbBytes: sum((n) => DB_SIDE.includes(n)), appBytes: sum((n) => n === "app") };
}

export function formatBytes(b: number): string {
  if (b >= GB) return `${+(b / GB).toFixed(1)} GB`;
  if (b >= MB) return `${+(b / MB).toFixed(1)} MB`;
  if (b >= KB) return `${+(b / KB).toFixed(1)} KB`;
  return `${b} B`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${+seconds.toFixed(1)} s`;
  return `${Math.round(seconds / 60)} min`;
}

const LIST_QUERY = `SELECT * FROM photos
ORDER BY created_at DESC LIMIT ${LIST_ROWS};`;
const BACKUP_COMMAND = "mysqldump --single-transaction photos_db > nightly.sql";

function result(request: string, hops: Hop[], fit: Fit, caption: string, restoreSeconds?: number): OpResult {
  return { request, hops, ...totals(hops), fit, caption, ...(restoreSeconds === undefined ? {} : { restoreSeconds }) };
}

export function runOp(place: Place, op: Op): OpResult {
  const inRow = place === "row";
  switch (op) {
    case "list": {
      const read = LIST_ROWS * (ROW_BYTES + (inRow ? PHOTO_BYTES : 0));
      const sent = LIST_ROWS * ROW_BYTES;
      return inRow
        ? result(
            LIST_QUERY,
            [
              { from: "db", to: "app", bytes: read, what: `${LIST_ROWS} rows, photos included` },
              { from: "app", to: "client", bytes: sent, what: `${LIST_ROWS} titles` },
            ],
            "costly",
            `The page shows ${LIST_ROWS} titles, but SELECT * drags every photo along: ${formatBytes(read)} read so the app can send ${formatBytes(sent)}. Naming the columns fixes this query; an ORM entity that loads the photo eagerly undoes it.`,
          )
        : result(
            LIST_QUERY,
            [
              { from: "db", to: "app", bytes: read, what: `${LIST_ROWS} rows, a key in each` },
              { from: "app", to: "client", bytes: sent, what: `${LIST_ROWS} titles and links` },
            ],
            "fits",
            `The same query, but each row holds a key instead of the photo: ${formatBytes(read)} read. The browser fetches the images from the CDN, not through you.`,
          );
    }
    case "upload": {
      if (inRow) {
        const written = PHOTO_BYTES + ROW_BYTES;
        return result(
          `INSERT INTO photos (owner_id, title, body)
VALUES (7, 'cat.jpg', ?);   -- ? is the 2 MB photo`,
          [
            { from: "client", to: "app", bytes: PHOTO_BYTES, what: "the photo" },
            { from: "app", to: "db", bytes: written, what: "INSERT, photo included" },
            { from: "db", to: "replicas", bytes: REPLICAS * written, what: `the same bytes, to ${REPLICAS} replicas` },
          ],
          "costly",
          "The photo crosses your app, is written to the database and its log, then shipped to every replica. A burst of uploads becomes replication lag for every other query reading from replicas.",
        );
      }
      const rowWrites = 2 * ROW_BYTES;
      return result(
        `POST /uploads           -- row PENDING, signed URL back
PUT  <signed URL>        -- 2 MB, straight to storage
POST /uploads/42/done    -- app checks it, row READY`,
        [
          { from: "client", to: "app", bytes: HANDSHAKE_BYTES, what: "ask for a URL, then confirm" },
          { from: "app", to: "db", bytes: rowWrites, what: "insert PENDING, then mark READY" },
          { from: "db", to: "replicas", bytes: REPLICAS * rowWrites, what: `the row, to ${REPLICAS} replicas` },
          { from: "client", to: "storage", bytes: PHOTO_BYTES, what: "the photo, via the signed URL" },
        ],
        "fits",
        "The 2 MB goes straight from the phone to object storage. Your app and database handle about a kilobyte: a row, a signed URL, and the check that the upload arrived.",
      );
    }
    case "download": {
      if (inRow) {
        const bytes = VIEWERS * PHOTO_BYTES;
        return result(
          `SELECT body FROM photos WHERE id = 42;   -- × ${VIEWERS.toLocaleString("en-IN")} views`,
          [
            { from: "db", to: "app", bytes, what: `the photo, ${VIEWERS.toLocaleString("en-IN")} times` },
            { from: "app", to: "client", bytes, what: "streamed to each viewer" },
          ],
          "costly",
          "Every view reads the photo out of the database and streams it through your app. While a phone downloads slowly, a database connection or 2 MB of app memory is tied up per view; a few hundred at once can drain the connection pool for everyone.",
        );
      }
      return result(
        `GET https://cdn.example.com/photos/42.jpg   -- × ${VIEWERS.toLocaleString("en-IN")} views`,
        [
          { from: "db", to: "app", bytes: VIEWERS * ROW_BYTES, what: "the row, for the link" },
          { from: "app", to: "client", bytes: VIEWERS * ROW_BYTES, what: "the page’s link" },
          { from: "storage", to: "cdn", bytes: PHOTO_BYTES, what: "one cache miss" },
          { from: "cdn", to: "client", bytes: VIEWERS * PHOTO_BYTES, what: "every view, from the edge" },
        ],
        "fits",
        `The CDN fetches the photo from storage once and serves the other ${(VIEWERS - 1).toLocaleString("en-IN")} views from its edge. Your database reads only the small row, and not even that if the page is cached.`,
      );
    }
    case "backup": {
      const bytes = PHOTOS * (ROW_BYTES + (inRow ? PHOTO_BYTES : 0));
      const restoreSeconds = bytes / RESTORE_BYTES_PER_SEC;
      return inRow
        ? result(
            BACKUP_COMMAND,
            [{ from: "db", to: "backup", bytes, what: `${PHOTOS.toLocaleString("en-IN")} rows, photos included` }],
            "costly",
            `Every night copies ${formatBytes(bytes)} of photos that mostly haven’t changed, and a restore must load all of it back before the app can start: about ${formatDuration(restoreSeconds)} at ${formatBytes(RESTORE_BYTES_PER_SEC)}/s, before index rebuilds.`,
            restoreSeconds,
          )
        : result(
            BACKUP_COMMAND,
            [{ from: "db", to: "backup", bytes, what: `${PHOTOS.toLocaleString("en-IN")} rows, a key in each` }],
            "fits",
            `The dump is ${formatBytes(bytes)} of rows and keys, restored in ${formatDuration(restoreSeconds)}. The photos are protected by the storage service itself (versioning, cross-region replication), on their own schedule.`,
            restoreSeconds,
          );
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * The two-phase upload, and what each failure leaves behind
 * --------------------------------------------------------------------------------------------- */

export const UPLOAD_RUNS = ["ok", "abandoned", "unconfirmed", "oversized"] as const;
export type UploadRun = (typeof UPLOAD_RUNS)[number];

export type RowState = "none" | "pending" | "ready" | "rejected" | "deleted";
export type ObjectState = "none" | "stored" | "oversized" | "deleted";
export type UrlState = "none" | "valid" | "expired";
export type Actor = "client" | "app" | "storage" | "sweeper" | "reader";

export type UploadFrame = {
  /** Who acts in this step, and to whom, with the request or event. Absent on the opening frame. */
  from?: Actor;
  to?: Actor;
  message?: string;
  row: RowState;
  object: ObjectState;
  url: UrlState;
  caption: string;
};

/** The upload's declared size, and what an oversized client actually sends. */
export const DECLARED_BYTES = PHOTO_BYTES;
export const OVERSIZED_BYTES = 2 * GB;
/** How long the signed URL is valid, and how old a PENDING row must be before the sweeper acts. */
export const URL_MINUTES = 15;
export const SWEEP_AFTER_HOURS = 24;

/** Whether readers can see the photo: only a READY row is shown. */
export const isVisible = (f: UploadFrame) => f.row === "ready";

export function uploadFrames(run: UploadRun): UploadFrame[] {
  const start: UploadFrame = { row: "none", object: "none", url: "none", caption: "A phone has a 2 MB photo, cat.jpg, to upload." };
  const requested: UploadFrame = {
    from: "client",
    to: "app",
    message: `POST /uploads { cat.jpg, ${formatBytes(DECLARED_BYTES)} }`,
    row: "pending",
    object: "none",
    url: "valid",
    caption: `The app checks the user may upload, inserts a row as PENDING, and returns a PUT URL for its key, signed for ${URL_MINUTES} minutes.`,
  };
  const uploaded: UploadFrame = {
    from: "client",
    to: "storage",
    message: `PUT ${formatBytes(DECLARED_BYTES)} to the signed URL`,
    row: "pending",
    object: "stored",
    url: "valid",
    caption: "The bytes go straight to object storage. Your app and database see none of this traffic.",
  };

  switch (run) {
    case "ok":
      return [
        start,
        requested,
        uploaded,
        {
          from: "client",
          to: "app",
          message: "POST /uploads/42/done",
          row: "ready",
          object: "stored",
          url: "valid",
          caption: `The app doesn’t take the client’s word for it: it HEADs the object, sees ${formatBytes(DECLARED_BYTES)} as declared, and marks the row READY.`,
        },
        {
          from: "reader",
          to: "app",
          message: "GET /photos/42",
          row: "ready",
          object: "stored",
          url: "valid",
          caption: "Readers now see the photo and get a CDN link to it. While the row was PENDING, nobody could.",
        },
      ];
    case "abandoned":
      return [
        start,
        requested,
        {
          from: "client",
          message: "App closed before the upload",
          row: "pending",
          object: "none",
          url: "valid",
          caption: "The user switched away. No bytes were sent; the row stays PENDING, so readers never see it.",
        },
        {
          from: "storage",
          message: `${URL_MINUTES} minutes pass: the URL expires`,
          row: "pending",
          object: "none",
          url: "expired",
          caption: "A late PUT would now get 403 Forbidden, and the client would have to ask for a new URL.",
        },
        {
          from: "sweeper",
          to: "storage",
          message: `PENDING for ${SWEEP_AFTER_HOURS} h: HEAD the key`,
          row: "deleted",
          object: "none",
          url: "expired",
          caption: "The sweeper finds the stale row, checks the key, finds no object, and deletes the row. Nothing is left behind.",
        },
      ];
    case "unconfirmed":
      return [
        start,
        requested,
        uploaded,
        {
          from: "client",
          message: "Network drops: “done” never arrives",
          row: "pending",
          object: "stored",
          url: "valid",
          caption: "The photo is in storage, but its row still says PENDING, so readers can’t see it.",
        },
        {
          from: "sweeper",
          to: "storage",
          message: `PENDING for ${SWEEP_AFTER_HOURS} h: HEAD the key`,
          row: "ready",
          object: "stored",
          url: "expired",
          caption: `The sweeper (or the storage’s “object created” event, much sooner) finds ${formatBytes(DECLARED_BYTES)} as declared and marks the row READY. Marking READY twice changes nothing, so both can safely try.`,
        },
      ];
    case "oversized":
      return [
        start,
        requested,
        {
          from: "client",
          to: "storage",
          message: `PUT ${formatBytes(OVERSIZED_BYTES)} to the signed URL`,
          row: "pending",
          object: "oversized",
          url: "valid",
          caption: `A pre-signed PUT doesn’t cap the size by itself, so storage accepts ${formatBytes(OVERSIZED_BYTES)} under a key meant for a ${formatBytes(DECLARED_BYTES)} photo.`,
        },
        {
          from: "client",
          to: "app",
          message: "POST /uploads/42/done",
          row: "rejected",
          object: "deleted",
          url: "valid",
          caption: `The HEAD check catches it: ${formatBytes(OVERSIZED_BYTES)} isn’t the ${formatBytes(DECLARED_BYTES)} declared, so the app deletes the object and rejects the row. A pre-signed POST with a content-length-range policy would have refused it at the door.`,
        },
      ];
  }
}
