import { Analogy } from "@/components/concept/analogy";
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
import { FanOutProvider, FanOutSim, ShowFanOut } from "@/components/sims/fan-out/fan-out-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { ANALOGY, DECISIONS, ENTRY_ROWS, PITFALLS, REDIS_CODE, STRATEGY_OPTIONS, TAKEAWAYS, WORKER_CODE } from "./content";

const slug = "fan-out-read-vs-write";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function FanOutPage() {
  return (
    <ConceptPage slug={slug}>
      <FanOutProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><FanOutSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="core-idea" title="Where does a home timeline get assembled?">
              <p>
                A home timeline shows the newest posts from everyone you follow. Somebody has to collect them.
                <strong> Fan-out</strong> is the step that spreads one post to its many readers, and the only real
                choice is <em>when</em> it happens.
              </p>
              <p>
                <strong>Fan-out on read</strong> (pull) does it when you open the app: fetch each followee’s recent
                posts and merge them. <strong>Fan-out on write</strong> (push) does it when someone posts: copy the
                post’s id into every follower’s precomputed feed, so opening the app reads one ready list.
                <strong> Hybrid</strong> pushes for ordinary accounts and pulls for the few with huge audiences.
              </p>
              <p>
                The lab’s reader follows 200 accounts: 180 friends with 300 followers each, 15 creators, 4 stars
                and one celebrity whose audience you set. Every number on the right is computed from those counts.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="fan-out-on-read" title="Fan-out on read: cheap posts, expensive loads">
              <p>
                The simplest design writes each post once, to its author’s list. Reading is a query: “newest posts by
                anyone I follow”. Posting costs nothing extra and a post is visible on the very next load.
              </p>
              <ShowFanOut action={{ type: "preset", patch: { strategy: "read" }, post: true }}>Show me a pull timeline</ShowFanOut>
              <p>
                The cost moves to every load. This reader’s timeline fetches 200 lists, takes the newest 20 from each
                and merges them: 32,000 comparisons and about 36 ms in the lab’s illustrative model, versus about
                2 ms for one precomputed list. That is paid on every refresh, by every user, and timelines are read far
                more often than posts are written. Twitter reported about 300K timeline reads a second against about
                6K writes a second in 2012.
              </p>
              <p>
                Spread across a sharded post store (see <ConceptLink slug="database-scaling" className={link}>database
                scaling</ConceptLink>), one load touches many shards, and its latency is set by the slowest one.
                When a celebrity posts and millions refresh at once, those reads all land on the same author’s list,
                a classic <ConceptLink slug="thundering-herd" className={link}>thundering herd</ConceptLink>.
              </p>
            </Section>

            <Section id="fan-out-on-write" title="Fan-out on write: precompute every feed">
              <p>
                Push fixes the read side. When a friend with 300 followers posts, a background worker writes 300 feed
                entries in about 3 ms at the lab’s illustrative 100K writes a second. Every follower’s load is now a
                single list read.
              </p>
              <ShowFanOut action={{ type: "preset", patch: { strategy: "write", poster: "ordinary" }, post: true }}>Show me a friend’s post fanned out</ShowFanOut>
              <p>
                The limitation is <strong>write amplification</strong>: one post becomes one write per follower.
                Switch to the celebrity with 50M followers. One post now means 50M feed writes, 3 GB of extra
                replicated feed storage, and 8 min 20 s before the last follower can see it. The first follower sees
                it almost at once; open the last follower’s timeline to watch the gap.
              </p>
              <ShowFanOut action={{ type: "preset", patch: { strategy: "write", poster: "celebrity", celebFollowers: 50_000_000, follower: "last" }, post: true }}>
                Show me a 50M-follower post
              </ShowFanOut>
              <p>
                Twitter described exactly this in its 2012 timelines talk: it could take up to 5 minutes for a tweet
                from Lady Gaga to reach her 31 million followers, against a goal of 5 seconds. The lab’s write rate is
                set to roughly that pace (31M in 5 minutes is about 100K a second). The writes also queue in front of
                everyone else’s posts, so ordinary users’ delivery slows down while a celebrity drains.
              </p>
            </Section>

            <Section id="hybrid" title="Hybrid: push for most, pull for the giants">
              <p>
                Neither extreme fits a skewed graph. Hybrid picks per author: below a follower threshold, push;
                at or above it, keep the author’s posts in their own list and merge them in at read time.
                A load reads the reader’s own feed plus one list per pulled followee.
              </p>
              <ShowFanOut action={{ type: "preset", patch: { strategy: "hybrid", poster: "celebrity", threshold: 1_000_000 }, post: true }}>Show me hybrid with a 1M threshold</ShowFanOut>
              <p>
                With a 1M threshold the celebrity’s post costs zero feed writes and is visible immediately. The
                reader’s load reads 6 lists (own feed, 4 stars, 1 celebrity) instead of 200. Drag the threshold:
                lowering it to 1K pulls all 20 creators, stars and the celebrity, so a load merges 21 lists; raising it to
                10M pushes the stars again and their posts cost 2M writes each.
              </p>
              <p>
                In 2012 Twitter said it was moving from doing all the work on writes to doing more on reads for
                “high value users”: not fanning out their tweets and merging them in at read time. The public talk
                gives no threshold; the lab’s values are illustrative.
              </p>
              <Callout>
                The threshold is a dial between write amplification and read merges. Pick it from your own follower
                distribution: high enough that most readers pull only a handful of lists, low enough that no single
                post floods the fan-out queue.
              </Callout>
            </Section>

            <Section id="inactive-users" title="Skip followers who are not reading">
              <p>
                Many followers of a large account have not opened the app in months. Writing into their feeds buys
                nothing. Twitter (2012) only wrote into the cached timelines of users active within the last 30 days,
                a window it tuned to cache capacity. A user returning after that gets their timeline
                <strong> reconstructed</strong>: look up who they follow, read those authors’ recent posts and refill
                the cache, which is a one-off fan-out on read.
              </p>
              <ShowFanOut action={{ type: "preset", patch: { strategy: "write", poster: "celebrity", skipInactive: true }, post: true }}>Show me skipping inactive followers</ShowFanOut>
              <p>
                With the lab’s illustrative 50% active share, the 10M-follower post drops to 5M writes and 50 s of
                drain. Skipping helps every strategy that pushes, but it does not remove the celebrity problem.
              </p>
            </Section>
          </div>
        </div>
      </FanOutProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="feed-storage" title="What a precomputed feed stores">
          <p>
            A pushed feed holds ids, not posts. Twitter’s 2012 design kept each home timeline as a native Redis list,
            capped at 800 entries and replicated on 3 machines. An entry is roughly 20 bytes:
          </p>
          <DataTable columns={["Field", "Size", "Why"]} rows={ENTRY_ROWS} caption="Fields of one feed entry" />
          <p>
            Reading a timeline then means taking the newest ids from the list and <strong>hydrating</strong> them:
            fetching text, media and counts from a post cache (see{" "}
            <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink>). Because
            entries are tiny, a 10M-follower post costs 600 MB of feed memory with 3 replicas, not 10M copies of the
            post. Do the same arithmetic for your own system with a{" "}
            <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-envelope estimate</ConceptLink>.
          </p>
          <p>
            The cap keeps a feed’s memory bounded: push to the head and trim the tail. A reader who scrolls past the
            cap falls back to a slower path that reads authors’ lists. In Redis the pattern is LPUSH followed by
            LTRIM, then LRANGE for the first page. Each command is atomic because Redis executes commands one at a
            time (see <ConceptLink slug="redis-single-threaded" className={link}>why Redis is single-threaded</ConceptLink>);
            send them in one pipeline or MULTI block so the pair is applied together.
          </p>
          <CodeBlock language="redis" caption="Redis commands for user 42's feed" code={REDIS_CODE} />
        </Section>

        <Section id="deletes-and-unfollows" title="Deletes, unfollows and blocks">
          <p>
            Pull handles these for free: the next load simply stops reading the deleted post or the unfollowed author.
            Push has already copied the id into many feeds, so the system has two options:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Remove</strong>: run another fan-out that deletes the id from every feed it reached. It is as expensive as the original post and it races with the original if that is still draining.</li>
            <li><strong>Filter at read time</strong>: hydration drops ids whose post is deleted and authors the reader no longer follows, has blocked or has muted. This is cheap and always correct, which is why the author id is kept in each entry.</li>
          </ul>
          <p>
            Most designs filter at read time and optionally clean feeds up in the background. An unfollow can
            also stop future pushes immediately while old entries age out past the cap.
          </p>
        </Section>

        <Section id="ranking" title="Chronological or ranked?">
          <p>
            Fan-out decides where candidates come from; ranking decides their order. A chronological feed can store
            ids newest first and return them as they are. A ranked feed scores candidates when the reader asks.
          </p>
          <p>
            Ranking pushes designs towards pull. Facebook’s Multifeed, described in 2015, builds News Feed at read
            time: an aggregator queries leaf servers that hold recent actions in memory, then ranks and filters them.
            LinkedIn’s FollowFeed (2016) chose fan-out on read too, citing push data that was 62 times larger and
            the need to re-sort every stored feed whenever a new relevance model shipped.
          </p>
        </Section>

        <Section id="hybrid-worker" title="A hybrid fan-out worker" collapsible>
          <p>
            The worker consumes post events from a durable queue (see{" "}
            <ConceptLink slug="message-queue-vs-pubsub" className={link}>message queues vs pub/sub</ConceptLink>), skips
            authors above the threshold and dormant followers, and writes in batches. The read path merges the
            pushed feed with the pulled authors.
          </p>
          <CodeBlock language="kotlin" caption="Hybrid fan-out: worker and read path (illustrative)" code={WORKER_CODE} />
          <SubHeading>Further reading</SubHeading>
          <ul className="list-disc space-y-1 pl-5">
            <li><a className={link} href="https://www.infoq.com/presentations/Twitter-Timeline-Scalability/">Raffi Krikorian, “Timelines at Scale”</a> (QCon San Francisco 2012) and the <a className={link} href="https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users/">High Scalability summary</a></li>
            <li><a className={link} href="https://engineering.fb.com/2015/03/10/production-engineering/serving-facebook-multifeed-efficiency-performance-gains-through-redesign/">Facebook Engineering, “Serving Facebook Multifeed”</a> (2015)</li>
            <li><a className={link} href="https://www.linkedin.com/blog/engineering/feed/followfeed-linkedin-s-feed-made-faster-and-smarter">LinkedIn Engineering, “FollowFeed”</a> (2016)</li>
            <li><a className={link} href="https://redis.io/docs/latest/commands/ltrim/">Redis LTRIM: capped lists</a></li>
          </ul>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: push, pull or hybrid?">
        <DecisionTable options={STRATEGY_OPTIONS} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
