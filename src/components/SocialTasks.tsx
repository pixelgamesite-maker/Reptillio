import { useState, type ReactNode } from "react";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { api } from "../lib/api";
import { CheckIcon, CommentIcon, FollowIcon, HeartIcon, RepostIcon, XGlyph } from "./Icons";

const ICONS: Record<string, ReactNode> = {
  follow: <FollowIcon size={18} />,
  like: <HeartIcon size={18} />,
  repost: <RepostIcon size={18} />,
  comment: <CommentIcon size={18} />,
};

/** Short labels for the chips; the full label is the tooltip. */
const SHORT: Record<string, string> = { follow: "Follow", like: "Like", repost: "Repost", comment: "Comment" };

/**
 * The social tasks that unlock Reptile Rush. Each one opens X (follow / like /
 * repost / reply) in a new tab and is ticked off on the server straight away.
 */
export function useSocialTask(onError?: (msg: string) => void) {
  const { state, tasks, run } = useGame();
  const { play } = useSound();
  const [busy, setBusy] = useState<string | null>(null);
  const done = new Set(state?.tasks_done ?? []);
  const next = tasks.find((t) => !done.has(t.key)) ?? null;

  async function doTask(key: string, href: string | null) {
    play("select");
    if (href) window.open(href, "_blank", "noopener,noreferrer");
    setBusy(key);
    const res = await run(() => api.completeTask(key));
    setBusy(null);
    if (!res.ok) onError?.(res.error);
  }

  return { state, tasks, done, next, busy, doTask };
}

export function SocialTasks({ onError }: { onError?: (msg: string) => void }) {
  const { state, tasks, done, busy, doTask } = useSocialTask(onError);

  if (!tasks.length) return <p className="dock-copy">Loading tasks…</p>;

  return (
    <ul className="social-tasks" aria-label="Social tasks">
      {tasks.map((t) => {
        const isDone = done.has(t.key);
        return (
          <li key={t.key}>
            <button
              className={`social-task ${isDone ? "is-done" : ""}`}
              disabled={isDone || busy === t.key || !state}
              onClick={() => doTask(t.key, t.href)}
              title={t.label}
            >
              <span className="social-ic">{isDone ? <CheckIcon size={16} /> : ICONS[t.key] ?? <XGlyph size={14} />}</span>
              <span>{SHORT[t.key] ?? t.label}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
