"use client";
import { useLanguage } from "./language";

import { useEffect, useRef, useState } from "react";
import { api } from "../lib/office";

type GoogleSdk = {
  initialize: (config: {
    client_id: string;
    nonce: string;
    callback: (result: { credential: string }) => void;
  }) => void;
  renderButton: (
    target: HTMLElement,
    options: Record<string, string | number>,
  ) => void;
};

let loading: Promise<GoogleSdk> | undefined;
function loadGoogle() {
  if (loading) return loading;
  loading = new Promise<GoogleSdk>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    function failed() {
      clearTimeout(timeout);
      script.remove();
      loading = undefined;
      reject(Error("Google sign-in unavailable."));
    }
    const timeout = setTimeout(failed, 12000);
    script.onerror = failed;
    script.onload = () => {
      clearTimeout(timeout);
      const sdk = (
        window as Window & { google?: { accounts?: { id?: GoogleSdk } } }
      ).google?.accounts?.id;
      if (sdk) resolve(sdk);
      else failed();
    };
    document.head.appendChild(script);
  });
  return loading;
}

export default function GoogleButton({
  clientId,
  link,
  submit,
}: {
  clientId: string;
  link: boolean;
  submit: (credential: string) => Promise<void>;
}) {
  const { tr, lang } = useLanguage();

  const target = useRef<HTMLDivElement>(null);
  const handler = useRef(submit);
  useEffect(() => {
    handler.current = submit;
  }, [submit]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const el = target.current!;
    let active = true;
    let submitted = false;
    setState("loading");
    async function start() {
      const sdk = await loadGoogle();
      if (!active) return;
      const { nonce } = await api<{ nonce: string }>(
        "auth/google/challenge",
        {},
      );
      if (!active) return;
      sdk.initialize({
        client_id: clientId,
        nonce,
        callback: async ({ credential }) => {
          if (!active || submitted) return;
          submitted = true;
          await handler.current(credential);
          if (active) retry((i) => i + 1);
        },
      });
      sdk.renderButton(el, {
        type: "standard",
        size: "large",
        shape: "pill",
        theme: "outline",
        text: "continue_with",
        locale: lang,
        width: Math.min(400, Math.max(200, el.clientWidth)),
      });
      setState("ready");
    }
    start().catch(() => {
      if (active) setState("failed");
    });
    return () => {
      active = false;
      el.replaceChildren();
    };
  }, [clientId, attempt, lang]);

  return (
    <>
      {link && (
        <small>
          {tr("Connect Google using the same email to sign in next time.")}
        </small>
      )}
      <div
        className="googleButton"
        ref={target}
        aria-busy={state === "loading"}
      ></div>
      {state === "loading" && <small>{tr("Loading Google sign-in…")}</small>}
      {state === "failed" && (
        <button type="button" onClick={() => retry((i) => i + 1)}>
          {tr("Retry Google sign-in")}
        </button>
      )}
      {!link && <span className="emailDivider">{tr("or use email")}</span>}
    </>
  );
}
