"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PiArrowRightBold, PiCheckBold, PiCopyBold, PiTicketDuotone, PiWarningCircleDuotone } from "react-icons/pi";

import { getMyCoupons, type MyCoupon, type MyCouponUse } from "@/lib/api/orders";
import { getClientSession, subscribeToClientSession, type ClientSession } from "@/lib/client-auth";
import { useCartStore } from "@/lib/stores/cart-store";

import "../account.css";
import "./reductions.css";

let cachedSession: ClientSession | null = null;
let cachedKey = "";
function snapshot() {
  const next = getClientSession();
  const key = next ? `${next.token}:${JSON.stringify(next.user)}` : "";
  if (key !== cachedKey) {
    cachedKey = key;
    cachedSession = next;
  }
  return cachedSession;
}
const serverSnapshot = () => null;

const euro = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(value);
const day = (value: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));

const STATUS_TEXT: Record<MyCoupon["status"], string> = { active: "Utilisable", upcoming: "Bientôt", used: "Utilisé", expired: "Expiré" };

function face(coupon: MyCoupon) {
  if (coupon.discountType === "FREE_SHIPPING") return { big: "Port", small: "offert" };
  const amount = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(coupon.discountValue);
  return { big: `−${amount}`, small: coupon.discountType === "PERCENT" ? "% de remise" : "€ de remise" };
}

function conditions(coupon: MyCoupon) {
  const list: string[] = [];
  if (coupon.minOrderAmount != null) list.push(`Dès ${euro(coupon.minOrderAmount)} d’achat`);
  if (coupon.minItems != null && coupon.minItems > 1) list.push(`${coupon.minItems} articles minimum`);
  if (coupon.maxDiscountAmount != null) list.push(`Remise plafonnée à ${euro(coupon.maxDiscountAmount)}`);
  if (coupon.firstOrderOnly) list.push("Première commande");
  if (coupon.excludeSaleItems) list.push("Hors articles en promotion");
  if (coupon.limitedProducts) list.push("Sur une sélection de produits");
  return list;
}

function validity(coupon: MyCoupon) {
  if (coupon.status === "upcoming" && coupon.validFrom) return `À partir du ${day(coupon.validFrom)}`;
  if (coupon.validUntil) return `Jusqu’au ${day(coupon.validUntil)}`;
  return "Sans date de fin";
}

type Data = { coupons: MyCoupon[]; history: MyCouponUse[] };

export function ReductionsClient() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToClientSession, snapshot, serverSnapshot);
  const setCouponCode = useCartStore((state) => state.setCouponCode);
  const [result, setResult] = useState<{ token: string; data: Data | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState("");
  const token = session?.token ?? "";

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getMyCoupons(token).then(
      (data) => {
        if (!cancelled) setResult({ token, data });
      },
      () => {
        if (!cancelled) setResult({ token, data: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
    } catch {
      setCopied("");
    }
  }

  function applyToCart(code: string) {
    setCouponCode(code);
    router.push("/cart");
  }

  const loaded = result?.token === token ? result : null;
  const coupons = loaded?.data?.coupons ?? [];
  const history = loaded?.data?.history ?? [];
  const usable = coupons.filter((coupon) => coupon.status === "active" || coupon.status === "upcoming");
  const past = coupons.filter((coupon) => coupon.status === "used" || coupon.status === "expired");
  const saved = history.reduce((sum, use) => sum + use.discount, 0);

  return (
    <main className="ac">
      <div className="ac-wrap">
        <nav aria-label="Fil d’Ariane" className="ac-crumbs">
          <Link href="/">Accueil</Link>
          <span aria-hidden="true">/</span>
          <Link href="/mon-compte">Mon compte</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Bons de réduction</span>
        </nav>

        <header className="ac-hero rd-hero">
          <div>
            <h1 className="ac-name">Bons de réduction</h1>
            <p className="ac-email">Vos codes actifs et avantages client.</p>
          </div>
          {loaded?.data ? (
            <ul className="rd-figures">
              <li>
                <strong>{usable.filter((coupon) => coupon.status === "active").length}</strong>
                <span>codes utilisables</span>
              </li>
              <li>
                <strong>{euro(saved)}</strong>
                <span>économisés sur vos commandes</span>
              </li>
            </ul>
          ) : null}
        </header>

        {!session ? (
          <section className="ac-section ac-empty">
            <strong>Connectez-vous pour voir vos codes</strong>
            <p>Les codes réservés à votre compte et vos économies apparaissent ici.</p>
            <Link href="/login?returnTo=/mon-compte/reductions" className="ac-btn is-red">
              Se connecter
              <PiArrowRightBold className="size-4" aria-hidden="true" />
            </Link>
          </section>
        ) : !loaded ? (
          <section className="ac-section ac-empty" aria-busy="true">
            <p>Chargement de vos codes…</p>
          </section>
        ) : !loaded.data ? (
          <section className="ac-section ac-empty" role="alert">
            <PiWarningCircleDuotone className="size-8" aria-hidden="true" />
            <strong>Impossible de charger vos codes</strong>
            <p>Vérifiez votre connexion, puis réessayez.</p>
            <button
              type="button"
              className="ac-btn rd-button"
              onClick={() => {
                setResult(null);
                setAttempt((value) => value + 1);
              }}
            >
              Réessayer
            </button>
          </section>
        ) : (
          <>
            <section className="ac-section" aria-labelledby="rd-mine">
              <h2 id="rd-mine" className="ac-title">
                Mes codes
              </h2>
              {usable.length === 0 ? (
                <div className="ac-empty">
                  <PiTicketDuotone className="size-8" aria-hidden="true" />
                  <strong>Aucun code pour le moment</strong>
                  <p>Les codes réservés à votre adresse e-mail apparaîtront ici. Un code reçu autrement se saisit directement dans le panier.</p>
                  <Link href="/cart" className="ac-btn is-line">
                    Aller au panier
                  </Link>
                </div>
              ) : (
                <ul className="rd-grid">
                  {usable.map((coupon) => {
                    const value = face(coupon);
                    const rules = conditions(coupon);
                    return (
                      <li key={coupon.code} className="rd-ticket">
                        <div className="rd-stub">
                          <strong>{value.big}</strong>
                          <span>{value.small}</span>
                        </div>
                        <div className="rd-body">
                          <div className="rd-head">
                            <p className="rd-code">{coupon.code}</p>
                            <span className={`rd-status is-${coupon.status}`}>{STATUS_TEXT[coupon.status]}</span>
                          </div>
                          {rules.length > 0 ? (
                            <ul className="rd-rules">
                              {rules.map((rule) => (
                                <li key={rule}>{rule}</li>
                              ))}
                            </ul>
                          ) : null}
                          <p className="rd-validity">{validity(coupon)}</p>
                          <div className="rd-actions">
                            <button type="button" className="rd-action" onClick={() => void copy(coupon.code)}>
                              {copied === coupon.code ? <PiCheckBold aria-hidden="true" /> : <PiCopyBold aria-hidden="true" />}
                              {copied === coupon.code ? "Code copié" : "Copier"}
                            </button>
                            {coupon.status === "active" ? (
                              <button type="button" className="rd-action is-main" onClick={() => applyToCart(coupon.code)}>
                                Utiliser dans mon panier
                                <PiArrowRightBold aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="rd-sr" aria-live="polite">
                {copied ? `Code ${copied} copié` : ""}
              </p>
            </section>

            {history.length > 0 ? (
              <section className="ac-section" aria-labelledby="rd-history">
                <h2 id="rd-history" className="ac-title">
                  Mes économies
                </h2>
                <ul className="rd-list">
                  {history.map((use) => (
                    <li key={use.orderId}>
                      <span className="rd-list-code">{use.code}</span>
                      <span>
                        Commande {use.reference ?? use.orderId.slice(-8).toUpperCase()} du {day(use.createdAt)}
                      </span>
                      <strong>{use.discount > 0 ? `−${euro(use.discount)}` : "Avantage appliqué"}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {past.length > 0 ? (
              <section className="ac-section" aria-labelledby="rd-past">
                <h2 id="rd-past" className="ac-title">
                  Codes terminés
                </h2>
                <ul className="rd-list">
                  {past.map((coupon) => (
                    <li key={coupon.code} className="is-past">
                      <span className="rd-list-code">{coupon.code}</span>
                      <span>
                        {face(coupon).big} {face(coupon).small}
                      </span>
                      <strong>{STATUS_TEXT[coupon.status]}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
        <div className="rd-end" />
      </div>
    </main>
  );
}
