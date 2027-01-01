import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { FeedProvider, FeedSim, ShowFeed } from "@/components/sims/photo-sharing/feed-sim";
import { IdDecoder } from "@/components/sims/photo-sharing/id-decoder";
import { VariantsSim } from "@/components/sims/photo-sharing/variants-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY, API, BOTTLENECKS, ESTIMATES, FUNCTIONAL, KOTLIN_CURSOR, KOTLIN_ID, NON_FUNCTIONAL, ORDER_DECISIONS, ORDER_OPTIONS,
  PAGING_DECISIONS, PAGING_OPTIONS, PITFALLS, READ_PATH, TABLES, TAKEAWAYS, UPLOAD_PATH,
} from "./content";

const slug = "design-photo-sharing";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

const SLIDES = "https://media.postgresql.org/sfpug/instagram_sfpug.pdf";
const HOW_IT_WORKS = "https://about.instagram.com/blog/announcements/shedding-more-light-on-how-instagram-works";
const RANKING = "https://about.instagram.com/blog/announcements/instagram-ranking-explained";

export default function PhotoSharingPage() {
  return (
    <ConceptPage slug={slug}>
      <FeedProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><FeedSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="requirements" title="Requirements">
              <p>
                “Design Instagram” is three problems behind one screen: take in photos reliably and turn them into
                files every device can display quickly, decide which posts each reader sees and in what order, and
                page through that list while it keeps changing. Pin the scope down first.
              </p>
              <SubHeading>Functional</SubHeading>
              <BulletList items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList items={NON_FUNCTIONAL} />
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                Illustrative inputs: 500 million daily users, one post per five users per day, a 12-megapixel original
                (4032 × 3024) plus five resized widths at about 0.2 bytes per pixel, three replicas, ten feed opens of two
                pages each per user, and 100 images viewed per user per day. The method is on the{" "}
                <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink> page.
              </p>
              <DataTable columns={["Quantity", "How", "Result"]} rows={ESTIMATES} />
              <p>
                Three conclusions. Storage grows by hundreds of petabytes a year, so media lives in blob storage, never
                in the database. Image egress is petabytes a day, so it must come from a{" "}
                <ConceptLink slug="cdn" className={link}>CDN</ConceptLink>, and the variant sent matters more than
                anything else for cost. Feed reads outnumber uploads by more than a hundred to one, so work is moved to
                write time where it can be: resize once, precompute feeds.
              </p>
            </Section>

            <Section id="api" title="API: upload, then create the post">
              <p>
                Upload is two steps. The app asks for an upload slot and gets a short-lived presigned URL, then sends the
                bytes straight to blob storage, so API servers never relay megabytes (see{" "}
                <ConceptLink slug="blobs-and-large-objects" className={link}>blobs and large objects</ConceptLink>; for large
                files the same idea becomes a resumable, chunked upload, as on the{" "}
                <ConceptLink slug="design-video-streaming" className={link}>video streaming</ConceptLink> page).
              </p>
              <CodeBlock language="http" caption="1. Ask for an upload URL (illustrative)" code={API.uploadInit} />
              <CodeBlock language="http" caption="2. Send the bytes straight to blob storage" code={API.put} />
              <p>
                Only then does the app create the post. The idempotency key is generated once when the user taps Share and
                reused on every retry, so a timeout cannot produce two posts (see{" "}
                <ConceptLink slug="idempotency" className={link}>idempotency</ConceptLink>).
              </p>
              <CodeBlock language="http" caption="3. Create the post" code={API.createPost} />
              <p>
                The feed is read with an opaque cursor: the client sends back whatever <code>nextCursor</code> it was given
                and never builds one. The response carries image URLs per width, so the client picks the variant.
              </p>
              <CodeBlock language="http" caption="Read the home feed" code={API.feed} />
            </Section>

            <Section id="data-model" title="Data model">
              <DataTable columns={["Table", "Key", "Columns", "Why"]} rows={TABLES} />
              <p>
                Canonical data (users, posts, follows) sits in a sharded relational store, keyed by user so one user’s
                posts and follows live together (see{" "}
                <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink> and{" "}
                <ConceptLink slug="consistent-hashing" className={link}>consistent hashing</ConceptLink>). Feeds are derived
                data in an in-memory store. Instagram’s 2012 slides describe exactly that split: “canonical data: PG
                [PostgreSQL], feeds/lists/sets: Redis, object cache: memcache”, with users mapped to thousands of logical
                shards by <code>user_id % number of logical shards</code> and logical shards mapped onto fewer physical
                machines (<a className={link} href={SLIDES}>Mike Krieger, “Sharding @ Instagram”, SFPUG, April 2012</a>).
              </p>
            </Section>

            <Section id="high-level" title="High-level design">
              <FlowChain label="Upload path" steps={UPLOAD_PATH} />
              <p>
                The upload service only signs URLs. <code>POST /posts</code> writes the post row and publishes a “post
                created” event; image workers and fan-out workers consume it independently from a queue (see{" "}
                <ConceptLink slug="message-queue-vs-pubsub" className={link}>message queue vs pub/sub</ConceptLink>), so a slow
                resize never blocks the author’s request.
              </p>
              <FlowChain label="Feed read path" steps={READ_PATH} />
              <p>
                The feed service reads the reader’s precomputed list of post ids, adds recent posts from followed
                celebrities, ranks, takes one page after the cursor, and hydrates the ids with post and counter data from a
                cache (see <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink>).
                Images are then fetched by the app from the CDN, not through the feed service. The sim beside the text is
                this read path.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="image-pipeline" title="Deep dive: from upload to image variants">
              <p>
                A phone photo is about 4,000 pixels wide; a feed draws it about 400 CSS pixels wide. Sending the original
                wastes bandwidth and battery, so after upload a worker decodes it once, strips metadata such as location
                if the product requires, and writes a fixed set of widths. Each variant is stored under a key derived from
                the content hash and width, so a URL never changes meaning and the CDN can cache it forever without purges.
              </p>
              <p>
                The client chooses: it knows its layout width and device pixel ratio (DPR), so it fetches the smallest
                variant at least <code>width × DPR</code> pixels across. Move the slider: a 390-pixel-wide image on a 3×
                phone needs 1,170 pixels, so it takes the 1440 variant; the same slot on a 1× laptop takes 640.
              </p>
              <VariantsSim />
              <p>
                Rare sizes can be produced on demand by an image-resizing edge service and cached, instead of stored for
                every photo. The CDN mechanics (edge caches, cache keys, purging) are on the{" "}
                <ConceptLink slug="cdn" className={link}>CDN</ConceptLink> page, and a heavier media pipeline with
                transcoding is on the <ConceptLink slug="design-video-streaming" className={link}>video streaming</ConceptLink> page.
              </p>
            </Section>

            <Section id="feed-generation" title="Deep dive: building the feed, push and pull">
              <p>
                Fan-out on write (push) copies each new post id into every follower’s feed list, so a read is one list
                lookup. Instagram’s launch feed worked this way: on a post, for each follower, <code>LPUSH feed:&lt;user_id&gt;
                &lt;media_id&gt;</code>, and a read was <code>LRANGE</code> on the reader’s list (<a className={link} href={SLIDES}>SFPUG
                slides, 2012</a>). With <strong>None</strong> pulled (pure push) there is one list per read, but every post by an account with 48
                million followers costs 48 million writes.
              </p>
              <ShowFeed action={{ type: "preset", settings: { threshold: Infinity }, events: ["page"] }}>Pure push</ShowFeed>
              <p>
                Pulling <strong>All</strong> (pure fan-out on read) has no write cost, but each read merges a timeline per followed account; a reader
                following 500 accounts would merge 500.
              </p>
              <ShowFeed action={{ type: "preset", settings: { threshold: 0 }, events: ["page"] }}>Pure pull</ShowFeed>
              <p>
                The usual answer is hybrid: push for ordinary accounts, pull for the few above a follower threshold. With
                <strong> 1M+</strong> the reader merges 4 lists and the write cost falls by orders of magnitude, while the
                page itself is identical in every mode, because the same posts reach the merge either way. Only the cost
                moves. The trade-offs, including inactive readers and how to choose the threshold, are on the{" "}
                <ConceptLink slug="fan-out-read-vs-write" className={link}>fan-out on read vs write</ConceptLink> page.
              </p>
              <ShowFeed action={{ type: "preset", settings: { threshold: 1_000_000 }, events: ["page"] }}>Hybrid at 1M followers</ShowFeed>
            </Section>

            <Section id="ranking" title="Deep dive: chronological or ranked">
              <p>
                A chronological feed is one sorted merge: newest first. Its limit appears when people follow more than they
                can read. Instagram launched in 2010 as a single chronological stream; “by 2016, people were missing 70% of
                all their posts in Feed, including almost half of posts from their close connections”, which is why it moved
                to a ranked feed (<a className={link} href={HOW_IT_WORKS}>Instagram, “Shedding More Light on How Instagram
                Works”, June 2021</a>).
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "chrono", threshold: 1_000_000 }, events: ["page"] }}>Chronological</ShowFeed>
              <p>
                Ranking scores each candidate and sorts by score. The sim uses a deliberately simple, illustrative score:
                affinity with the author × log10(10 + likes per 1,000 followers) × a recency decay that halves every six
                hours. Switch to <strong>Ranked</strong>: mia’s two posts, a close friend, rise above fresher posts from
                accounts the reader rarely interacts with.
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "ranked", threshold: 1_000_000 }, events: ["page"] }}>Ranked</ShowFeed>
              <p>
                Real systems replace the formula with models. Instagram’s 2023 explainer says Feed starts from recent posts by
                people you follow, that the main signals are your activity, information about the post, information about
                the person who posted and your history of interacting with them, and that the predictions it weighs most are
                how likely you are to spend a few seconds on a post, comment, like, share or tap the profile photo; a
                “Following” option still shows the last 30 days of followed posts in chronological order
                (<a className={link} href={RANKING}>Instagram, “Instagram Ranking Explained”, May 2023</a>).
              </p>
              <Callout>
                Recency decay means a score changes every second. Compute the ranked list once per session with a frozen
                “now” (the sim does) and page through that snapshot; pulling to refresh re-ranks.
              </Callout>
            </Section>

            <Section id="pagination" title="Deep dive: paging a feed that keeps changing">
              <p>
                Offset pagination asks for “items 5 to 8”. That breaks when the list changes between requests. In the
                chronological feed, load page 1, let a new post arrive at the top, then load page 2 by offset: every item
                moved down one, so the last item of page 1 comes back as the first of page 2.
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "chrono", paging: "offset" }, events: ["page", "newPost", "page"] }}>New post, offset paging</ShowFeed>
              <p>
                A keyset cursor says “after the item with sort key k and id i”. The next page is the items strictly after
                that position, wherever they now sit, so nothing repeats. The new post is above the reader and waits for a
                refresh (the “new posts” pill apps show).
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "chrono", paging: "cursor" }, events: ["page", "newPost", "page"] }}>Same, keyset cursor</ShowFeed>
              <p>
                Deletions break offsets the other way. Delete a post the reader already saw: everything moves up one and
                offset 4 now starts one item later, so one post is never shown. The cursor still resumes right after the
                last item served.
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "ranked", paging: "offset" }, events: ["page", "deleteSeen", "page"] }}>Delete a seen post, offset paging</ShowFeed>
              <p>
                The same happens in a ranked feed whenever a new post scores above the reader’s position. Because two posts
                can tie on the sort key, the post id is part of the cursor as a tie-breaker, and the cursor is encoded
                (base64 here) so clients treat it as opaque and the server can change its contents later.
              </p>
              <ShowFeed action={{ type: "preset", settings: { order: "ranked", paging: "offset" }, events: ["page", "newPost", "page"] }}>Ranked, new post, offset paging</ShowFeed>
            </Section>

            <Section id="ids" title="Deep dive: post ids that sort by time">
              <p>
                Posts are sharded by author, so a single auto-increment column cannot number them, and random UUIDs do not
                sort by time. Instagram’s 2012 scheme packs a 64-bit id from three fields: 41 bits of milliseconds since a
                custom epoch, 13 bits of logical shard id and 10 bits of a per-shard sequence, generated inside PostgreSQL by a
                PL/pgSQL function (<code>nextval(…) % 1024</code> for the sequence, then shifts by 23 and 10)
                (<a className={link} href={SLIDES}>SFPUG slides, 2012</a>). Ids then sort by creation time, the shard can be
                read back out of any id, and each shard can issue 1,024 ids per millisecond.
              </p>
              <IdDecoder />
              <CodeBlock language="kotlin" caption="Packing and unpacking the id" code={KOTLIN_ID} />
              <p>
                Other layouts (Snowflake’s worker id and 12-bit sequence, ULIDs) and their failure modes, such as a clock
                moving backwards, are on the{" "}
                <ConceptLink slug="distributed-unique-id-generation" className={link}>distributed unique ID generation</ConceptLink> page.
              </p>
            </Section>
          </div>
        </div>
      </FeedProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Where", "Why it hurts", "Mitigation"]} rows={BOTTLENECKS} />
          <p>
            Counters are a classic place to give up exactness: an in-memory atomic increment (see{" "}
            <ConceptLink slug="redis-single-threaded" className={link}>Redis: single-threaded</ConceptLink>) absorbs bursts
            and is flushed to the database in batches, and a viral post’s count is shown rounded anyway. Name the two main
            trade-offs explicitly. <strong>Write cost vs read cost</strong>: the celebrity threshold moves work between post
            time and read time. <strong>Freshness vs stability</strong>: a frozen ranked list pages cleanly but hides newer posts
            until a refresh.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: chronological or ranked, offset or cursor">
        <SubHeading>Chronological or ranked feed</SubHeading>
        <DecisionTable options={ORDER_OPTIONS} rows={ORDER_DECISIONS} />
        <SubHeading>Offset or keyset cursor</SubHeading>
        <DecisionTable options={PAGING_OPTIONS} rows={PAGING_DECISIONS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions interviewers ask">
          <SubHeading>How would stories that vanish after 24 hours work?</SubHeading>
          <p>
            A separate, small store keyed by author with a 24-hour TTL on each story, and a “stories tray” per reader built
            from the accounts they follow that posted in the last day (pull is cheap because the window is short). Media is
            stored like photos; deletion after expiry is a background job, not a read-time filter alone.
          </p>
          <SubHeading>How do explore and search work?</SubHeading>
          <p>
            Explore recommends posts from accounts you do not follow: candidate generation (similar users, popular in your
            region) feeds a ranking model like the feed’s. Search indexes handles, names and hashtags in a search engine fed by
            the post-created events.
          </p>
          <SubHeading>How are notifications sent?</SubHeading>
          <p>
            Likes, comments and follows publish events; a notification service batches them (“12 people liked your post”),
            applies preferences and rate limits, and sends through the platform push services. It reads the same event stream
            as fan-out, it does not call into the post path.
          </p>
          <SubHeading>What happens on delete, block or a private account?</SubHeading>
          <p>
            Pushed feed entries are only ids, so a deleted post is filtered out when ids are hydrated and lazily removed from
            lists; the media is deleted from blob storage and purged from the CDN (content-hash URLs make that a targeted
            purge). Privacy is checked at read time on hydration, because a follow can be removed after the fan-out happened.
          </p>
          <SubHeading>How does it work across regions?</SubHeading>
          <p>
            Serve reads and images from the nearest region and edge; keep each user’s canonical data in a home region and
            replicate asynchronously, accepting that a new post reaches distant followers a little later. See{" "}
            <ConceptLink slug="multi-region-architecture" className={link}>multi-region architecture</ConceptLink>.
          </p>
        </Section>

        <Section id="in-code" title="What it looks like in code" collapsible>
          <p>An opaque keyset cursor and the next-page query over a ranked, frozen candidate list.</p>
          <CodeBlock language="kotlin" caption="FeedCursor" code={KOTLIN_CURSOR} />
          <p>
            Against a database the filter becomes a <code>WHERE (key, post_id) &lt; (:key, :id) ORDER BY key DESC, post_id
            DESC LIMIT :n</code> over an index on <code>(key, post_id)</code>: a seek, however deep the reader scrolls.
          </p>
        </Section>

        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
