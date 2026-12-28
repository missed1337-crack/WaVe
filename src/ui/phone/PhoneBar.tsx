import { useRef } from "react";
import { useAmoled } from "../shell/interfaceMode";
import { useNav } from "../shell/useNav";
import type { JSX } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "../account/Avatar";
import { useSync } from "../ports/sync";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { goBack, isTabRoute } from "./back";
import styles from "./phone.module.css";

export function PhoneBar(): JSX.Element {
  const amoled = useAmoled();
  const menu = useRef<HTMLDialogElement>(null);
  const { sections, go } = useNav();
  const account = useSync()?.account;
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const openSettings = useModalStore((state) => state.openSettings);
  return (
    <header className={styles.bar}>
      {isTabRoute(pathname) ? (
        <button type="button" className={styles.brand} aria-label={t("ui.account.title")}
          aria-haspopup={amoled ? "dialog" : undefined}
          onClick={() => amoled ? menu.current?.showModal() : navigate("/profile")}>
          <Avatar account={account ?? null} size={34} />
        </button>
      ) : (
        <button type="button" className={styles.barButton} aria-label={t("ui.nav.back")} onClick={() => goBack(navigate, pathname)}>
          <Icon name="back" size={24} />
        </button>
      )}
      <span className={styles.barEnd}>
        <button type="button" className={styles.barButton} aria-label={t("ui.nav.settings")} onClick={openSettings}>
          <Icon name="settings" size={24} />
        </button>
      </span>
      {amoled && <dialog ref={menu} className={styles.jump} aria-label={t("ui.nav.label")}
        onClick={event => { if (event.target === event.currentTarget) menu.current?.close(); }}>
        {[...sections, {id:"profile", href:"/profile", label:t("ui.account.title"), icon:null}].map(item =>
          <a key={item.id} href={"#" + item.href} aria-current={pathname === item.href ? "page" : undefined}
            onClick={event => { menu.current?.close(); go(event, item.href); }}>
            {item.icon ? <Icon name={item.icon} size={20} /> : <Avatar account={account ?? null} size={20} />}
            {item.label}
          </a>)}
        <button type="button" onClick={() => { menu.current?.close(); openSettings(); }}>
          <Icon name="settings" size={20} />{t("ui.nav.settings")}
        </button>
      </dialog>}
    </header>
  );
}
