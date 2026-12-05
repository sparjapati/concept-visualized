import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ConnectionsSim } from "@/components/sims/tomcat-threading/connections-sim";
import { LoadSim } from "@/components/sims/tomcat-threading/load-sim";
import { NioWalk } from "@/components/sims/tomcat-threading/nio-walk";
import { LoadProvider, ShowMeLoad, type LoadAction } from "@/components/sims/tomcat-threading/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  CALL_CENTRE,
  CONFIG_CODE,
  DEFAULTS,
  DEFAULTS_COLUMNS,
  EPOLL_CODE,
  FLOW_CODE,
  HANDSHAKE_CODE,
  HTTP_OPTIONS,
  HTTP_ROWS,
  LIMITS,
  LIMITS_COLUMNS,
  MISCONCEPTIONS,
  POLLER_CODE,
  PROXY_CODE,
  ROLES,
  ROLES_COLUMNS,
  STACK_CODE,
  STREAMS_CODE,
  TAKEAWAYS,
  THREAD_OPTIONS,
  THREAD_ROWS,
  TRAFFIC,
  VIRTUAL_CODE,
  VOCAB,
  VOCAB_COLUMNS,
} from "./content";

const SLUG = "tomcat-threading";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ action, children }: { action: Omit<Extract<LoadAction, { type: "set" }>, "type">; children: React.ReactNode }) {
  return <ShowMeLoad action={{ type: "set", ...action }}>{children}</ShowMeLoad>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

// Slider positions: see THREAD_OPTIONS, DURATION_OPTIONS, RATE_OPTIONS and SLOW_OPTIONS in the store.
export default function TomcatThreadingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <LoadProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Threads are for people who can’t program state machines.”</p>
          <p className="mt-1 text-sm">Alan Cox</p>
          <p className="mt-2 text-sm italic text-pretty">
            Deliberately overstated, but it is exactly why a couple of poller threads can watch thousands of sockets.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <LoadSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Connections and threads are separate resources">
              <p>
                When a browser talks to a Spring Boot app over HTTPS, several layers each do one job. The most useful idea on this page:{" "}
                <strong>a server can hold tens of thousands of open connections while only a couple of hundred threads run application code.</strong>
              </p>
              <CodeBlock language="text" caption="The layers" code={STACK_CODE} />
              <p>
                This page covers everything <em>below</em> the first step of the{" "}
                <Link href="/concepts/spring-request-lifecycle/" className={link}>
                  Spring request lifecycle
                </Link>{" "}
                (&quot;Client to Tomcat&quot;): how the bytes reach Tomcat and which thread ends up running your controller. (Netty, used by WebFlux, is
                a different model.) Use the panel to set the arrival rate, the request duration and the pool size, and watch where requests wait.
              </p>
              <Row>
                <Show action={{ rate: 3, duration: 2, threads: 4, slow: 0, virtual: false }}>Show me: plenty of workers</Show>
                <Show action={{ rate: 3, duration: 4, threads: 4, slow: 0, virtual: false }}>Show me: overload</Show>
                <Show action={{ rate: 1, duration: 2, threads: 1, slow: 4, virtual: false }}>Show me: a few hung requests</Show>
              </Row>
            </Section>

            <Section id="keep-alive" title="Does every HTTPS request do a TCP and TLS handshake?">
              <p>
                No. Browsers reuse connections: <strong>keep-alive</strong> (persistent connections). The handshakes are paid{" "}
                <strong>once per connection</strong>, not once per request, which matters because a TLS handshake costs an extra network round trip (or
                two) plus asymmetric crypto.
              </p>
              <CodeBlock language="text" code={HANDSHAKE_CODE} />
              <p>
                The connection stays open until either side closes it: an idle timeout, <code>Connection: close</code>, or the server sending{" "}
                <code>FIN</code>. If the server closed an idle connection, the <em>next</em> request pays for a fresh TCP and TLS handshake.
              </p>
            </Section>

            <Section id="http-versions" title="HTTP/1.1 versus HTTP/2">
              <p>
                The short version, aimed at what it means for Tomcat. A single HTTP/1.1 connection handles one request/response at a time, so the next
                request cannot start until the previous response is written (<strong>head-of-line blocking</strong>). Browsers work around it by
                opening about six parallel connections per host, each with its own handshake, congestion window and server memory. HTTP/2 needs only
                <strong> one</strong> connection, in which each request/response pair is an independent <strong>stream</strong>.
              </p>
              <CodeBlock language="text" code={STREAMS_CODE} />
              <SubHeading>What multiplexing actually is</SubHeading>
              <p>
                HTTP/2 chops every request and response into small <strong>frames</strong>, each tagged with its stream ID, and interleaves them on the
                wire. The receiver demultiplexes them into per-stream buffers and reassembles each one, so several requests are genuinely in flight over
                one connection and a slow response no longer blocks the ones behind it.
              </p>
              <Analogy items={TRAFFIC} />
              <SubHeading>Decision checklist: HTTP/1.1 or HTTP/2, and where to terminate it?</SubHeading>
              <DecisionTable options={HTTP_OPTIONS} rows={HTTP_ROWS} />
              <Callout emphasis>
                Default: let a reverse proxy or load balancer handle HTTP/2 with browsers, and let Spring Boot speak HTTP/1.1 keep-alive behind it.
              </Callout>
              <p>
                Enabling HTTP/2 in Spring Boot directly (<code>server.http2.enabled=true</code>) is mainly worth it when clients hit the app directly.
                Protocol termination and the <code>{"X-Forwarded-*"}</code> gotchas it introduces are covered in{" "}
                <Link href="/concepts/protocol-termination/" className={link}>
                  protocol termination
                </Link>
                , and the protocol history in{" "}
                <Link href="/concepts/http-versions/" className={link}>
                  HTTP versions
                </Link>
                .
              </p>
            </Section>

            <Section id="sockets-threads" title="Does one socket own one thread?">
              <p>
                <strong>No.</strong> This is the most common misconception. Tomcat&apos;s NIO connector has three distinct roles:
              </p>
              <DataTable columns={ROLES_COLUMNS} rows={ROLES} caption="Acceptor, poller and worker threads" />
              <p>One poller thread monitoring 10,000 sockets is completely normal. Step through one connection and one request:</p>
              <NioWalk />
              <SubHeading>How epoll makes that possible</SubHeading>
              <p>
                The poller doesn&apos;t loop over every socket asking &quot;any data yet?&quot;. It registers interest with the kernel (conceptually{" "}
                <em>&quot;notify me when socket #57 has data&quot;</em>) and then blocks. When packets arrive, the kernel wakes the thread and returns{" "}
                <strong>only the sockets that are ready</strong>. Cost scales with <em>active</em> sockets, not <em>registered</em> ones. That is the
                whole trick behind &quot;a few threads, thousands of connections.&quot;
              </p>
              <CodeBlock language="kotlin" code={EPOLL_CODE} />
              <p>
                <code>epoll</code> is the Linux name; macOS and BSD use <code>kqueue</code>, Windows uses IOCP-style APIs. Java hides all of them behind{" "}
                <code>java.nio.channels.Selector</code>, which Tomcat&apos;s NIO connector uses.
              </p>
              <Analogy items={CALL_CENTRE} intro="A call centre." />
            </Section>

            <Section id="thread-types" title="What each thread type does">
              <CodeBlock language="text" caption="Poller versus worker" code={POLLER_CODE} />
              <p>
                Pollers never read the request, never parse it and never run business logic: in Tomcat&apos;s NIO connector the bytes are read by the
                worker that picks the socket up. Then the worker hands the socket back to a poller and returns to the pool while the connection stays
                open. For HTTP/2 the worker also demultiplexes the frames, and <strong>HTTP/2 does not create a thread per stream</strong>: each stream
                becomes a pool task only once it forms a complete request.
              </p>
              <SubHeading>Two details that decide who holds a worker</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Incomplete request headers don&apos;t hold one.</strong> If a client has sent half a request line, Tomcat parks the socket
                    back with the poller until more bytes arrive, so a trickle of header bytes (Slowloris style) costs a socket, not a thread.
                  </>,
                  <>
                    <strong>A slow request body does.</strong> Once the servlet is running, <code>request.inputStream.read()</code> blocks, so a slow
                    upload holds its worker until the body is in. Likewise a handler waiting on a slow database holds its worker.
                  </>,
                ]}
              />
            </Section>

            <Section id="idle" title="Idle connections consume no worker threads">
              <p>
                10,000 open connections, all idle, means 0 workers in use. An idle connection costs a file descriptor, kernel socket buffers and a
                little Tomcat bookkeeping, <strong>not</strong> a thread from <code>threads.max</code>. A worker is taken only when the socket has
                data to process, and released as soon as the response is written. Conversely, if 100 of 100 idle connections send a request at once,
                up to 100 workers are busy.
              </p>
              <ConnectionsSim />
              <p>
                Idle connections are not free forever: Tomcat closes one after <code>server.tomcat.keep-alive-timeout</code> (which falls back to{" "}
                <code>server.tomcat.connection-timeout</code>; check your version&apos;s default, since the embedded value is not the 20 s of the stock{" "}
                <code>server.xml</code>), or after <code>maxKeepAliveRequests</code> requests on it (Tomcat&apos;s default is 100), at which point the
                next request pays a new handshake.
              </p>
            </Section>

            <Section id="overload" title="Overload: why latency explodes">
              <p>Spring Boot 3&apos;s defaults (Tomcat 10.1, NIO connector):</p>
              <DataTable columns={DEFAULTS_COLUMNS} rows={DEFAULTS} caption="Spring Boot 3 Tomcat connector defaults" />
              <p>
                Between the sockets and the workers sits one more queue: the worker pool&apos;s <strong>task queue</strong>, effectively unbounded. A
                request that finds every worker busy simply waits there, and nothing is refused. That is why overload shows up as latency, not
                errors.
              </p>
              <CodeBlock language="properties" caption="Tuning example" code={CONFIG_CODE} />
              <p>
                Suppose 10,000 clients all send a request at the same moment, each takes 100 ms, and there are 100 workers: 100 run and 9,900 queue.
                They drain in batches of 100, each ~100 ms, so the last waits ~99 batches, about <strong>9.9 seconds</strong>, before it even starts.
                Total response time is queue wait plus processing, and under overload almost all of it is <em>queue wait</em>. That is why p99 latency
                collapses long before CPU saturates, and why the fix is usually &quot;make requests shorter, add capacity, shed load&quot;, not &quot;raise
                the thread count&quot;: more threads on the same CPU just means more context switching.
              </p>
              <Row>
                <Show action={{ rate: 3, duration: 4, threads: 4, slow: 0, virtual: false }}>Show me: arrivals beat the pool</Show>
                <Show action={{ rate: 3, duration: 4, threads: 4, slow: 0, virtual: true }}>Show me: the same on virtual threads</Show>
              </Row>
              <p>
                When the <em>workers</em> are the bottleneck, requests queue in the pool and latency grows. When the <em>sockets</em> are, new connections
                wait in the backlog and then are refused. Two separate failure modes, two separate limits:
              </p>
              <DataTable columns={LIMITS_COLUMNS} rows={LIMITS} caption="The two independent limits" />
              <p>
                <strong>10,000 open connections and 100 active worker threads is a perfectly healthy state,</strong> not a misconfiguration.
              </p>
            </Section>

            <Section id="virtual-threads" title="Virtual threads: the worker pool stops being the limit">
              <p>
                Since Spring Boot 3.2 on JDK 21+, <code>spring.threads.virtual.enabled=true</code> makes Tomcat run each request on a{" "}
                <strong>new virtual thread</strong> instead of a pooled platform thread. The acceptor and pollers are unchanged; only the &quot;worker&quot;
                role changes. A virtual thread that blocks (on a database call, an HTTP client, <code>sleep</code>) is unmounted from its carrier thread,
                so thousands of blocked requests cost memory, not OS threads.
              </p>
              <CodeBlock language="kotlin" code={VIRTUAL_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>threads.max</code> no longer limits request concurrency.
                    </strong>{" "}
                    <code>max-connections</code> and <code>accept-count</code> still apply, since they are about sockets.
                  </>,
                  <>
                    <strong>The queue moves to whatever is scarce next.</strong> Raising concurrency from 200 to 10,000 in-flight requests just sends
                    10,000 callers to a HikariCP pool of 10 (its default), a rate-limited API or a single lock. Size and bound those, or you have moved
                    the queue somewhere harder to see.
                  </>,
                  <>
                    <strong>Pinning.</strong> On JDK 21 to 23, a virtual thread that blocks inside a <code>synchronized</code> block pins its carrier
                    thread, which brings back a small, hidden worker limit. JDK 24 (JEP 491) removes the <code>synchronized</code> case.
                  </>,
                  <>
                    <strong>CPU-bound work gains nothing.</strong> Virtual threads help when requests mostly <em>wait</em>.
                  </>,
                ]}
              />
              <p>
                See <Link href="/concepts/java-concurrency/" className={link}>Java concurrency</Link> for virtual threads themselves.
              </p>
            </Section>

            <Section id="proxy" title="Where a reverse proxy fits">
              <CodeBlock language="text" code={PROXY_CODE} />
              <p>
                NGINX (or an ALB, Envoy, Cloudflare) takes over TLS termination, HTTP/2 and HTTP/3, keep-alive and idle-connection management,
                connection pooling to the backend and slow-client buffering, leaving Spring Boot mostly business logic. The connection counts on the two
                sides are unrelated: because backend connections are reused, Spring Boot never needs one socket per browser. This is also why a
                slow-client attack (Slowloris) is best absorbed at the proxy.
              </p>
            </Section>

            <Section id="flow" title="Complete flow, end to end">
              <CodeBlock language="text" code={FLOW_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: platform threads or virtual threads?">
          <DecisionTable options={THREAD_OPTIONS} rows={THREAD_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              If requests mostly wait and you are blocked by <code>threads.max</code> while CPU and the database sit idle, virtual threads remove the
              cap, but you must then bound the downstream yourself. If requests burn CPU, or the cap protects something fragile, keep the pool.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="vocabulary" title="Vocabulary that is easy to conflate">
            <DataTable columns={VOCAB_COLUMNS} rows={VOCAB} caption="Connection, socket, stream, frame, poller and worker" />
          </Section>

          <Section id="misconceptions" title="Common misconceptions">
            <PitfallList items={MISCONCEPTIONS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/spring-request-lifecycle/" className={link}>
                    The Spring request lifecycle
                  </Link>
                  : what happens after a worker picks the request up.
                </>,
                <>
                  <Link href="/concepts/spring-execution-contexts/" className={link}>
                    Spring execution contexts
                  </Link>
                  : how <code>@Async</code> and <code>@Scheduled</code> run on threads outside the Tomcat worker pool.
                </>,
                <>
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    Redis and its single thread
                  </Link>
                  : the same event-loop-over-many-sockets idea, taken to its extreme.
                </>,
                <>
                  <Link href="/concepts/latency-percentiles/" className={link}>
                    Latency percentiles
                  </Link>
                  : why the p99 collapse is invisible in mean latency.
                </>,
                <>
                  <Link href="/concepts/websockets/" className={link}>
                    WebSockets
                  </Link>
                  : what happens when connections stop being short-lived entirely.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </LoadProvider>
    </ConceptPage>
  );
}
