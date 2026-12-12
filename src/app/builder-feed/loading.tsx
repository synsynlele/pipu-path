import styles from "./screen.module.css";

export default function LoadingBuilderFeed() {
  return (
    <p role="status" className={styles.feedLoading}>
      Opening PipuPath…
    </p>
  );
}
