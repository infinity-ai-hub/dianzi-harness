// @vitest-environment jsdom
/** Browser-auth waiting modal supports reopen, link copy, and cancel without leaving login stuck. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AccountSettings, DesktopComposerGate, DesktopLauncher, QuotaErrorCard, desktopAccount } from '../src/client/AccountSettings.tsx'

afterEach(cleanup)
afterEach(() => { vi.unstubAllGlobals() })

const t = (key: string) => key

function setup() {
  let resolveAuth: ((ok: boolean) => void) | undefined
  const bridge = vi.fn(async (command: string) => {
    if (command === 'login' || command === 'register') {
      return new Promise<boolean>((resolve) => { resolveAuth = resolve })
    }
    if (command === 'authUrl') return 'https://platform.dianzikaigong.com/desktop-auth?state=fixture'
    if (command === 'reopenAuth') return true
    if (command === 'cancelAuth') {
      resolveAuth?.(false)
      resolveAuth = undefined
      return true
    }
    return null
  })
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const store = desktopAccount(bridge)
  return { bridge, store, writeText }
}

it('opens a cancellable waiting modal with reopen and copy-link actions during browser login', async () => {
  const { bridge, store, writeText } = setup()
  render(<DesktopLauncher wide settingsOpen={false} openSettings={vi.fn()} openOnboarding={vi.fn()} store={store} t={t} />)

  const trigger = screen.getByRole('button', { name: 'login / register' })
  fireEvent.click(trigger)

  expect(await screen.findByRole('dialog', { name: 'authWaitingLoginTitle' })).toBeTruthy()
  expect(trigger.hasAttribute('disabled')).toBe(true)

  const copyBtn = await screen.findByRole('button', { name: 'copyAuthLink' })
  await waitFor(() => { expect(copyBtn.hasAttribute('disabled')).toBe(false) })
  fireEvent.click(copyBtn)
  await waitFor(() => {
    expect(writeText).toHaveBeenCalledWith('https://platform.dianzikaigong.com/desktop-auth?state=fixture')
  })

  fireEvent.click(screen.getByRole('button', { name: 'reopenBrowser' }))
  expect(bridge).toHaveBeenCalledWith('reopenAuth')

  fireEvent.click(screen.getAllByRole('button', { name: 'cancel' })[1]!)
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger.hasAttribute('disabled')).toBe(false)
  })
  expect(bridge).toHaveBeenCalledWith('cancelAuth')
})

it('shows the register waiting title when initiated from AccountSettings', async () => {
  const { store } = setup()
  render(<>
    <DesktopLauncher wide settingsOpen openSettings={vi.fn()} openOnboarding={vi.fn()} store={store} t={t} />
    <AccountSettings close={vi.fn()} store={store} t={t} />
  </>)

  fireEvent.click(screen.getByRole('button', { name: 'register' }))
  expect(await screen.findByRole('dialog', { name: 'authWaitingRegisterTitle' })).toBeTruthy()

  fireEvent.click(screen.getAllByRole('button', { name: 'cancel' })[0]!)
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('renders a single login/register button in DesktopComposerGate that triggers browser auth', async () => {
  const { bridge, store } = setup()
  render(<>
    <DesktopLauncher wide settingsOpen={false} openSettings={vi.fn()} openOnboarding={vi.fn()} store={store} t={t} />
    <DesktopComposerGate variant="composer" store={store} t={t} />
  </>)

  expect(screen.getByText('composerLoginTitle')).toBeTruthy()
  const signInButtons = screen.getAllByRole('button', { name: 'login / register' })
  fireEvent.click(signInButtons[1]!)
  expect(await screen.findByRole('dialog', { name: 'authWaitingLoginTitle' })).toBeTruthy()
  expect(bridge).toHaveBeenCalledWith('login')

  fireEvent.click(screen.getAllByRole('button', { name: 'cancel' })[1]!)
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('opens the account settings top-up page when clicking topup on QuotaErrorCard', () => {
  const { store } = setup()
  const openSettings = vi.fn()
  render(<>
    <DesktopLauncher wide settingsOpen={false} openSettings={openSettings} openOnboarding={vi.fn()} store={store} t={t} />
    <QuotaErrorCard store={store} t={t} />
  </>)

  expect(screen.getByText('quotaInsufficient')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'topup' }))
  expect(openSettings).toHaveBeenCalledWith('account')
})
