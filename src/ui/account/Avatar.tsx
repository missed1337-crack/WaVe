import { useState, type JSX } from "react";
import { Icon } from "../icons/Icon";
import { avatarUrl, type SyncStatus } from "../ports/sync";
import styles from "./account.module.css";

/** The account's picture, its first letter without one, a plain figure when nobody is signed in. */
export function Avatar({ account, size }: { account: SyncStatus["account"]; size: number }): JSX.Element {
  const src = account ? avatarUrl(account) : null;
  const [broken, setBroken] = useState<string | null>(null);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.44) };
  if (src && broken !== src)
    return <img data-account-avatar="" className={styles.avatar} style={style} src={src} alt="" draggable={false} onError={() => setBroken(src)} />;
  return (
    <span data-account-avatar="" className={styles.avatar} style={style} aria-hidden="true">
      {account ? [...account.user][0].toUpperCase() : <Icon name="artist" size={size > 40 ? 24 : 20} />}
    </span>
  );
}
