import { hideCurrentModal } from '../globalState'
import { useIsModalActive } from './utilsApp'
import Screen from './Screen'
import Button from './Button'
import styles from './CreditsAboutModal.module.css'

/** CraftHub credits page, opened with the Credits button on the main menu */
export default () => {
  const isModalActive = useIsModalActive('credits')

  if (!isModalActive) return null

  return (
    <Screen
      title=""
      backdrop
      className={styles.modalScreen}>
      <div className={styles.container}>
        <h2 className={styles.title}>Credits</h2>

        <div className={styles.contentWrapper}>
          <h3 className={styles.sectionTitle}>Creators of CraftHub:</h3>
          <ul className={styles.list}>
            <li className={styles.listItem}>
              - <a className={styles.link} href="https://github.com/zardoy/minecraft-web-client" target="_blank" rel="noopener noreferrer">zardoy/minecraft-web-client</a> - the web client CraftHub is built on
            </li>
            <li className={styles.listItem}>- Aiden Rager - creator of CraftHub</li>
          </ul>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
            <Button onClick={() => hideCurrentModal()}>Done</Button>
          </div>
        </div>
      </div>
    </Screen>
  )
}
