import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { BootSim } from "@/components/sims/dev-random/boot-sim";
import { CloneSim } from "@/components/sims/dev-random/clone-sim";
import { DepletionSim } from "@/components/sims/dev-random/depletion-sim";
import { PrngSim } from "@/components/sims/dev-random/prng-sim";
import { DevRandomProvider, ShowMeBoot } from "@/components/sims/dev-random/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { BootState } from "@/components/sims/dev-random/store";
import { APIS, BAKERY_ANALOGY, BELIEFS, INSPECT_CODE, JVM_APIS, MISTAKES, OPTIONS, ROWS, SOURCES, TAKEAWAYS, TOKEN_CODE } from "./content";

const SLUG = "dev-random";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ patch, children }: { patch: Partial<BootState>; children: React.ReactNode }) {
  return <ShowMeBoot action={{ type: "set", patch }}>{children}</ShowMeBoot>;
}

export default function DevRandomPage() {
  return (
    <ConceptPage slug={SLUG}>
      <DevRandomProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The generation of random numbers is too important to be left to chance.” Robert Coveyou</p>
          <p className="mt-2 text-sm italic text-pretty">
            On a modern kernel, the choice between the two device files is far less important than almost everyone thinks.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <BootSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What /dev/random is">
              <p>
                It isn’t a file. It’s a <strong>character special device</strong>: reading it calls into the kernel and returns random
                bytes. Alongside it sit <code>/dev/urandom</code> and the <code>getrandom(2)</code> syscall, and all three are front doors
                to <strong>one</strong> kernel generator.
              </p>
              <p>
                Software is deterministic: the same instructions on the same inputs produce the same outputs. So the kernel harvests{" "}
                <strong>physical unpredictability</strong> and hands it out through one audited generator. Those bytes become session tokens,
                TLS keys, SSH host keys, salts and CSRF tokens; if they’re guessable, everything built on them is forgeable.
              </p>
            </Section>

            <Section id="how-it-works" title="Harvest, pool, seed, stretch">
              <p>
                <strong>1. Harvest</strong> unpredictable events. <strong>2. Mix</strong> them into a pool and use it to{" "}
                <strong>seed a CSPRNG</strong> (a ChaCha20 construction). <strong>3. Serve reads from the CSPRNG.</strong> You are not
                handed raw noise; you are handed the output of a cipher whose key came from that noise.
              </p>
              <DataTable columns={["Source", "Why it’s unpredictable"]} rows={SOURCES} />
              <Analogy items={BAKERY_ANALOGY} />
              <p>
                The sim tracks one boot. The line is entropy credited to the pool; the dashed threshold is the moment the generator is
                seeded. Try a first-boot embedded device with no hardware RNG: that is where the wait is long.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show patch={{ era: "modern", profile: "busy", cpuRng: false, api: "dev-random", t: 0.1 }}>Show me: reading at 0.1 s on a busy server</Show>
                <Show patch={{ era: "legacy", profile: "embedded", cpuRng: false, api: "dev-urandom", t: 30 }}>Show me: urandom on a legacy embedded boot</Show>
              </div>
            </Section>

            <Section id="obsolete-advice" title="The advice you’ve heard, and why it’s obsolete">
              <p>
                The classic rule: use <code>/dev/random</code> for long-lived keys because it’s “more random”, <code>/dev/urandom</code> for
                everything else. It rested on an <strong>entropy depletion</strong> model: each read consumes entropy, and{" "}
                <code>/dev/random</code> blocks until more accumulates. That doesn’t apply to a seeded CSPRNG: once it holds 256 bits, a
                stream cipher yields effectively unlimited output that nothing is “used up” by.
              </p>
              <DepletionSim />
              <p>
                Since <strong>Linux 5.6</strong> (2020), <code>/dev/random</code> blocks only until the CSPRNG is initialised, never again,
                and the 5.17/5.18 rework made the two paths essentially one generator.
              </p>
              <DataTable columns={["", "Old belief", "Reality on a modern kernel"]} rows={BELIEFS} />
              <p>
                <strong>The real danger is reading too early.</strong> <code>/dev/urandom</code> answers before seeding, and those bytes may be
                predictable. The 2012 <em>Mining Your Ps and Qs</em> study found thousands of internet-facing devices with factorable RSA
                keys, because embedded devices generated SSH/TLS keys at first boot before any entropy existed. On ordinary modern hardware the
                window is about a second, thanks to <code>RDSEED</code>, timing sources and a jitter fallback; it’s long only where nearly
                none of those exist.
              </p>
            </Section>

            <Section id="what-to-use" title="What to actually use">
              <DataTable columns={["API", "Behaviour", "Use it when"]} rows={APIS} />
              <p>
                <code>getrandom()</code> exists because a syscall can say “wait until safe, then never wait again”, which a file read can’t.
                It also can’t fail because the process ran out of file descriptors or sits in a chroot without <code>/dev</code>.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>macOS and BSD:</strong> <code>/dev/random</code> and <code>/dev/urandom</code> are the same device and neither
                    blocks. Prefer <code>arc4random_buf()</code>.
                  </>,
                  <>
                    <strong>Windows:</strong> <code>BCryptGenRandom</code>; the device-file question doesn’t arise.
                  </>,
                ]}
              />
              <CodeBlock language="bash" caption="Inspecting it" code={INSPECT_CODE} />
              <Callout>
                On kernels since 5.18, <code>entropy_avail</code> sits at 256 once initialised and stays there. A low or static number isn’t
                a problem to fix; alerting on it is obsolete folklore.
              </Callout>
            </Section>

            <Section id="non-crypto" title="Why a plain PRNG is a different animal">
              <p>
                A non-cryptographic generator like <code>java.util.Random</code> is a formula: new state from old state, output a slice of
                it. Seeing outputs reveals the state, and the state predicts <strong>every</strong> later output. A CSPRNG is designed so
                that no feasible amount of output reveals its key.
              </p>
              <PrngSim />
              <CodeBlock language="kotlin" caption="The trap: one import apart" code={TOKEN_CODE} />
              <p>
                <code>kotlin.random.Random</code> and <code>java.util.Random</code> are for simulations, shuffling and jitter. Anything an
                attacker benefits from guessing must come from <code>SecureRandom</code>. <code>UUID.randomUUID()</code> is backed by{" "}
                <code>SecureRandom</code>, so it’s fine as an unguessable ID, though at 122 random bits it’s conventionally not a bearer token.
              </p>
            </Section>

            <Section id="jvm-and-clones" title="From the JVM, and the cloned-VM trap">
              <DataTable columns={["Java API", "Provider", "Reads"]} rows={JVM_APIS} />
              <p>
                Hence the classic incident: <strong>a service hangs for seconds or minutes at startup</strong> on a freshly-booted VM because
                something called <code>getInstanceStrong()</code> before the kernel finished seeding. The workaround{" "}
                <code>-Djava.security.egd=file:/dev/./urandom</code> works because the JDK special-cases the literal strings and the{" "}
                <code>/./</code> defeats the match. Treat it as a legacy patch: use a plain <code>SecureRandom</code> for tokens, and give VMs a{" "}
                <code>virtio-rng</code> device.
              </p>
              <p>
                <strong>A container isn’t separately entropy-starved:</strong> it shares the host kernel’s CSPRNG. The problem belongs to
                freshly-booted VMs, bare-metal embedded devices, and cloned VM images that resume with identical RNG state.
              </p>
              <CloneSim />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide which source to use">
          <DecisionTable options={OPTIONS} rows={ROWS} />
          <p className="max-w-3xl">
            <strong>Default to <code>SecureRandom</code> (or <code>getrandom</code>) for everything.</strong> Drop to a plain PRNG only when
            you need reproducibility or are certain predictability is harmless; the speed difference almost never justifies the risk.
          </p>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <BulletList spacing="relaxed" items={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/authentication/" className={link}>
                    Authentication
                  </Link>
                  : session IDs, tokens, TOTP secrets and passkey keypairs all start life as CSPRNG output.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </DevRandomProvider>
    </ConceptPage>
  );
}
