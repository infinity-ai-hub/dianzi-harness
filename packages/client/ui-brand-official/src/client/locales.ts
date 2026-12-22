/** Account controls and home headings in the supported client languages. */
export const dictionaries = {
  zh: {
    synced: '已成功同步 {count} 个模型',
    account: '账号与余额', usdBalance: '账号余额（美元）', refresh: '刷新余额', refreshed: '已刷新', topup: '额度充值', models: '模型接入', modelHint: '同步会创建或复用 dianzi-harness 专用令牌，调用模型会消耗账号额度。重新同步将更新点子开工模型列表。', usdAmount: '充值金额（美元）', minimum: '单笔最低充值金额', airwallex: '空中云汇',
    sync: '同步模型', syncing: '正在同步模型…', syncFailed: '模型未同步，点击重试', login: '登录', register: '注册', wallet: '额度充值', close: '关闭', browser: '在浏览器中打开', heading: '今天想做点什么？', name: '点子开工', currency: 'USD',
    access: '登录点子开工账号，查看账号额度并完成充值。', empty: '暂无消费记录', balance: '账号额度', profile: '个人资料', usage: '使用明细', logout: '退出登录', custom: '充值金额', payNow: '立即支付', payable: '待支付金额', opened: '已打开支付页面，请在浏览器中完成支付', failed: '无法同步，请在浏览器中打开', unknown: '订单状态未知，请先到钱包核对', retry: '重试',
    cancel: '取消', authWaitingLoginTitle: '等待浏览器登录', authWaitingRegisterTitle: '等待浏览器注册', authWaitingDescription: '已打开系统浏览器，请在浏览器中完成授权。如果页面已关闭，可以重新打开或复制链接。', authWaitingStatus: '正在等待浏览器返回授权结果…', reopenBrowser: '重新打开浏览器', copyAuthLink: '复制登录链接', authLinkCopied: '已复制链接',
    composerLoginTitle: '登录点子开工，开始对话', composerLoginDesc: '登录后自动同步可用模型，即可开始对话',
    quotaValidity: '额度有效期为 1 年', supportedPayments: '支持支付方式', bankCard: '银行卡', termsNotice: '购买即同意平台 {terms}', termsOfService: '服务条款',
    quotaInsufficient: '当前账户余额不足以完成当前任务，请先完成充值后再继续。',
  },
  en: {
    synced: 'Models synced: {count}',
    account: 'Account and balance', usdBalance: 'Balance (USD)', refresh: 'Refresh balance', refreshed: 'Updated', topup: 'Top up balance', models: 'Model access', modelHint: 'Sync creates or reuses the dianzi-harness token and updates the Dianzi model list. Model calls spend account balance.', usdAmount: 'Amount (USD)', minimum: 'Minimum amount', airwallex: 'Airwallex',
    sync: 'Sync models', syncing: 'Syncing models…', syncFailed: 'Models unavailable · Retry', login: 'Sign in', register: 'Sign up', wallet: 'Top up balance', close: 'Close', browser: 'Open in browser', heading: 'What’s on your mind?', name: '点子开工', currency: 'USD',
    access: 'Sign in to view your balance and top up.', empty: 'No usage yet', balance: 'Balance', profile: 'Profile', usage: 'Usage', logout: 'Sign out', custom: 'Custom amount', payNow: 'Pay now', payable: 'Amount to pay', opened: 'Payment page opened in your browser.', failed: 'Sync failed. Open in browser.', unknown: 'Order status unknown. Check your wallet first.', retry: 'Retry',
    cancel: 'Cancel', authWaitingLoginTitle: 'Waiting for browser sign-in', authWaitingRegisterTitle: 'Waiting for browser sign-up', authWaitingDescription: 'Your browser has opened. Complete authorization there, or reopen or copy the link if you closed the page.', authWaitingStatus: 'Waiting for browser authorization…', reopenBrowser: 'Reopen browser', copyAuthLink: 'Copy sign-in link', authLinkCopied: 'Link copied',
    composerLoginTitle: 'Sign in to Dianzi to start chatting', composerLoginDesc: 'Available models sync automatically after you sign in.',
    quotaValidity: 'Balance is valid for 1 year', supportedPayments: 'Supported payment methods', bankCard: 'Bank card', termsNotice: 'By purchasing, you agree to the platform {terms}.', termsOfService: 'Terms of Service',
    quotaInsufficient: 'Your account balance is insufficient to complete this task. Please top up before continuing.',
  },
  ja: {
    synced: '{count} 件のモデルを同期しました',
    account: 'アカウントと残高', usdBalance: '残高（米ドル）', refresh: '残高を更新', refreshed: '更新しました', topup: '残高チャージ', models: 'モデル接続', modelHint: '同期すると dianzi-harness トークンを作成または再利用し、モデル一覧を更新します。利用時に残高を消費します。', usdAmount: '金額（米ドル）', minimum: '最低金額', airwallex: 'Airwallex',
    sync: 'モデルを同期', syncing: '同期中…', syncFailed: 'モデル同期を再試行', login: 'ログイン', register: '新規登録', wallet: '残高チャージ', close: '閉じる', browser: 'ブラウザで開く', heading: '何を始めましょうか？', name: '点子开工', currency: 'USD',
    access: 'ログインして残高の確認とチャージを行えます。', empty: '利用履歴はありません', balance: '残高', profile: 'プロフィール', usage: '利用明細', logout: 'ログアウト', custom: '金額', payNow: '今すぐ支払う', payable: 'お支払い金額', opened: 'ブラウザで支払いページを開きました', failed: '同期できません。ブラウザで開いてください', unknown: '注文状況をウォレットで確認してください', retry: '再試行',
    cancel: 'キャンセル', authWaitingLoginTitle: 'ブラウザでのログインを待機中', authWaitingRegisterTitle: 'ブラウザでの新規登録を待機中', authWaitingDescription: 'ブラウザを開きました。ブラウザで認証を完了してください。ページを閉じた場合は、再度開くかリンクをコピーできます。', authWaitingStatus: 'ブラウザからの認証結果を待っています…', reopenBrowser: 'ブラウザを再度開く', copyAuthLink: 'ログインリンクをコピー', authLinkCopied: 'リンクをコピーしました',
    composerLoginTitle: 'ログインして会話を始めましょう', composerLoginDesc: 'ログインすると利用可能なモデルが自動で同期されます。',
    quotaValidity: '残高の有効期限は 1 年間です', supportedPayments: '対応する支払い方法', bankCard: 'カード', termsNotice: '購入によりプラットフォームの{terms}に同意したものとみなされます。', termsOfService: '利用規約',
    quotaInsufficient: '現在のタスクを完了するにはアカウント残高が不足しています。チャージしてから続行してください。',
  },
  es: {
    synced: 'Modelos sincronizados: {count}',
    account: 'Cuenta y saldo', usdBalance: 'Saldo (USD)', refresh: 'Actualizar saldo', refreshed: 'Actualizado', topup: 'Recargar saldo', models: 'Acceso a modelos', modelHint: 'La sincronización crea o reutiliza el token dianzi-harness y actualiza la lista. Las llamadas consumen saldo.', usdAmount: 'Importe (USD)', minimum: 'Importe mínimo', airwallex: 'Airwallex',
    sync: 'Sincronizar modelos', syncing: 'Sincronizando…', syncFailed: 'Reintentar sincronización', login: 'Iniciar sesión', register: 'Registrarse', wallet: 'Recargar saldo', close: 'Cerrar', browser: 'Abrir en el navegador', heading: '¿Qué tienes en mente?', name: '点子开工', currency: 'USD',
    access: 'Inicia sesión para ver tu saldo y recargar.', empty: 'Sin consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Cerrar sesión', custom: 'Importe', payNow: 'Pagar ahora', payable: 'Importe a pagar', opened: 'Página de pago abierta en el navegador', failed: 'No se pudo sincronizar. Abre el navegador.', unknown: 'Comprueba el pedido en tu cartera.', retry: 'Reintentar',
    cancel: 'Cancelar', authWaitingLoginTitle: 'Esperando el inicio de sesión en el navegador', authWaitingRegisterTitle: 'Esperando el registro en el navegador', authWaitingDescription: 'Se abrió el navegador. Completa la autorización allí, o vuelve a abrir o copia el enlace si cerraste la página.', authWaitingStatus: 'Esperando la autorización del navegador…', reopenBrowser: 'Volver a abrir el navegador', copyAuthLink: 'Copiar enlace de inicio de sesión', authLinkCopied: 'Enlace copiado',
    composerLoginTitle: 'Inicia sesión para empezar a chatear', composerLoginDesc: 'Los modelos disponibles se sincronizan automáticamente al iniciar sesión.',
    quotaValidity: 'El saldo es válido durante 1 año', supportedPayments: 'Métodos de pago admitidos', bankCard: 'Tarjeta', termsNotice: 'Al comprar, aceptas los {terms} de la plataforma.', termsOfService: 'Términos de servicio',
    quotaInsufficient: 'Tu saldo es insuficiente para completar esta tarea. Recarga antes de continuar.',
  },
  fr: {
    synced: 'Modèles synchronisés : {count}',
    account: 'Compte et solde', usdBalance: 'Solde (USD)', refresh: 'Actualiser', refreshed: 'Actualisé', topup: 'Recharger le solde', models: 'Accès aux modèles', modelHint: 'La synchronisation crée ou réutilise le jeton dianzi-harness et actualise la liste. Les appels consomment le solde.', usdAmount: 'Montant (USD)', minimum: 'Montant minimum', airwallex: 'Airwallex',
    sync: 'Synchroniser les modèles', syncing: 'Synchronisation…', syncFailed: 'Réessayer la synchronisation', login: 'Connexion', register: 'Inscription', wallet: 'Recharger le solde', close: 'Fermer', browser: 'Ouvrir dans le navigateur', heading: 'Une idée en tête ?', name: '点子开工', currency: 'USD',
    access: 'Connectez-vous pour consulter votre solde et recharger.', empty: 'Aucune utilisation', balance: 'Solde', profile: 'Profil', usage: 'Utilisation', logout: 'Déconnexion', custom: 'Montant', payNow: 'Payer maintenant', payable: 'Montant à payer', opened: 'Page de paiement ouverte dans le navigateur', failed: 'Échec de synchronisation. Ouvrez le navigateur.', unknown: 'Vérifiez la commande dans le portefeuille.', retry: 'Réessayer',
    cancel: 'Annuler', authWaitingLoginTitle: 'En attente de connexion dans le navigateur', authWaitingRegisterTitle: 'En attente d’inscription dans le navigateur', authWaitingDescription: 'Votre navigateur s’est ouvert. Terminez l’autorisation dans celui-ci, ou rouvrez ou copiez le lien si vous avez fermé la page.', authWaitingStatus: 'En attente de l’autorisation du navigateur…', reopenBrowser: 'Rouvrir le navigateur', copyAuthLink: 'Copier le lien de connexion', authLinkCopied: 'Lien copié',
    composerLoginTitle: 'Connectez-vous pour commencer à discuter', composerLoginDesc: 'Les modèles disponibles se synchronisent automatiquement après connexion.',
    quotaValidity: 'Le solde est valable 1 an', supportedPayments: 'Moyens de paiement pris en charge', bankCard: 'Carte bancaire', termsNotice: 'En achetant, vous acceptez les {terms} de la plateforme.', termsOfService: 'Conditions d’utilisation',
    quotaInsufficient: 'Votre solde est insuffisant pour terminer cette tâche. Rechargez avant de continuer.',
  },
  de: {
    synced: 'Synchronisierte Modelle: {count}',
    account: 'Konto und Guthaben', usdBalance: 'Guthaben (USD)', refresh: 'Aktualisieren', refreshed: 'Aktualisiert', topup: 'Guthaben aufladen', models: 'Modellzugang', modelHint: 'Die Synchronisierung erstellt oder nutzt das dianzi-harness-Token und aktualisiert die Modellliste. Anfragen verbrauchen Guthaben.', usdAmount: 'Betrag (USD)', minimum: 'Mindestbetrag', airwallex: 'Airwallex',
    sync: 'Modelle synchronisieren', syncing: 'Synchronisierung…', syncFailed: 'Erneut synchronisieren', login: 'Anmelden', register: 'Registrieren', wallet: 'Guthaben aufladen', close: 'Schließen', browser: 'Im Browser öffnen', heading: 'Was hast du vor?', name: '点子开工', currency: 'USD',
    access: 'Melde dich an, um dein Guthaben anzusehen und aufzuladen.', empty: 'Noch kein Verbrauch', balance: 'Guthaben', profile: 'Profil', usage: 'Verbrauch', logout: 'Abmelden', custom: 'Betrag', payNow: 'Jetzt bezahlen', payable: 'Zu zahlender Betrag', opened: 'Zahlungsseite im Browser geöffnet', failed: 'Synchronisierung fehlgeschlagen. Im Browser öffnen.', unknown: 'Bestellung in der Wallet prüfen.', retry: 'Erneut versuchen',
    cancel: 'Abbrechen', authWaitingLoginTitle: 'Warten auf Anmeldung im Browser', authWaitingRegisterTitle: 'Warten auf Registrierung im Browser', authWaitingDescription: 'Dein Browser wurde geöffnet. Schließe die Autorisierung dort ab oder öffne bzw. kopiere den Link erneut, falls du die Seite geschlossen hast.', authWaitingStatus: 'Warten auf Browser-Autorisierung…', reopenBrowser: 'Browser erneut öffnen', copyAuthLink: 'Anmeldelink kopieren', authLinkCopied: 'Link kopiert',
    composerLoginTitle: 'Melde dich an, um zu chatten', composerLoginDesc: 'Verfügbare Modelle werden nach der Anmeldung automatisch synchronisiert.',
    quotaValidity: 'Das Guthaben ist 1 Jahr gültig', supportedPayments: 'Unterstützte Zahlungsmethoden', bankCard: 'Bankkarte', termsNotice: 'Mit dem Kauf stimmst du den {terms} der Plattform zu.', termsOfService: 'Nutzungsbedingungen',
    quotaInsufficient: 'Dein Guthaben reicht für diese Aufgabe nicht aus. Bitte lade dein Guthaben auf, bevor du fortfährst.',
  },
  ru: {
    synced: 'Синхронизировано моделей: {count}',
    account: 'Аккаунт и баланс', usdBalance: 'Баланс (USD)', refresh: 'Обновить баланс', refreshed: 'Обновлено', topup: 'Пополнение баланса', models: 'Доступ к моделям', modelHint: 'Синхронизация создаёт или использует токен dianzi-harness и обновляет список. Запросы расходуют баланс.', usdAmount: 'Сумма (USD)', minimum: 'Минимальная сумма', airwallex: 'Airwallex',
    sync: 'Синхронизировать модели', syncing: 'Синхронизация…', syncFailed: 'Повторить синхронизацию', login: 'Войти', register: 'Регистрация', wallet: 'Пополнить баланс', close: 'Закрыть', browser: 'Открыть в браузере', heading: 'О чём поговорим?', name: '点子开工', currency: 'USD',
    access: 'Войдите, чтобы проверить баланс и пополнить счёт.', empty: 'Нет расходов', balance: 'Баланс', profile: 'Профиль', usage: 'Расходы', logout: 'Выйти', custom: 'Сумма', payNow: 'Оплатить', payable: 'Сумма к оплате', opened: 'Страница оплаты открыта в браузере', failed: 'Ошибка синхронизации. Откройте в браузере.', unknown: 'Проверьте заказ в кошельке.', retry: 'Повторить',
    cancel: 'Отмена', authWaitingLoginTitle: 'Ожидание входа в браузере', authWaitingRegisterTitle: 'Ожидание регистрации в браузере', authWaitingDescription: 'Браузер открыт. Завершите авторизацию в нём или откройте либо скопируйте ссылку снова, если закрыли страницу.', authWaitingStatus: 'Ожидание авторизации из браузера…', reopenBrowser: 'Открыть браузер снова', copyAuthLink: 'Копировать ссылку для входа', authLinkCopied: 'Ссылка скопирована',
    composerLoginTitle: 'Войдите, чтобы начать диалог', composerLoginDesc: 'Доступные модели автоматически синхронизируются после входа.',
    quotaValidity: 'Срок действия баланса — 1 год', supportedPayments: 'Поддерживаемые способы оплаты', bankCard: 'Банковская карта', termsNotice: 'Совершая покупку, вы принимаете {terms} платформы.', termsOfService: 'Условия использования',
    quotaInsufficient: 'Недостаточно средств для завершения задачи. Пополните баланс, чтобы продолжить.',
  },
  pt: {
    synced: 'Modelos sincronizados: {count}',
    account: 'Conta e saldo', usdBalance: 'Saldo (USD)', refresh: 'Atualizar saldo', refreshed: 'Atualizado', topup: 'Recarregar saldo', models: 'Acesso aos modelos', modelHint: 'A sincronização cria ou reutiliza o token dianzi-harness e atualiza a lista. As chamadas consomem saldo.', usdAmount: 'Valor (USD)', minimum: 'Valor mínimo', airwallex: 'Airwallex',
    sync: 'Sincronizar modelos', syncing: 'Sincronizando…', syncFailed: 'Tentar sincronizar novamente', login: 'Entrar', register: 'Criar conta', wallet: 'Recarregar saldo', close: 'Fechar', browser: 'Abrir no navegador', heading: 'O que você tem em mente?', name: '点子开工', currency: 'USD',
    access: 'Entre para consultar seu saldo e recarregar.', empty: 'Sem consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Sair', custom: 'Valor', payNow: 'Pagar agora', payable: 'Valor a pagar', opened: 'Página de pagamento aberta no navegador', failed: 'Falha ao sincronizar. Abra no navegador.', unknown: 'Confira o pedido na carteira.', retry: 'Tentar de novo',
    cancel: 'Cancelar', authWaitingLoginTitle: 'Aguardando login no navegador', authWaitingRegisterTitle: 'Aguardando cadastro no navegador', authWaitingDescription: 'Seu navegador foi aberto. Conclua a autorização lá ou reabra ou copie o link se tiver fechado a página.', authWaitingStatus: 'Aguardando autorização do navegador…', reopenBrowser: 'Reabrir navegador', copyAuthLink: 'Copiar link de login', authLinkCopied: 'Link copiado',
    composerLoginTitle: 'Entre para começar a conversar', composerLoginDesc: 'Os modelos disponíveis são sincronizados automaticamente após o login.',
    quotaValidity: 'O saldo é válido por 1 ano', supportedPayments: 'Formas de pagamento aceitas', bankCard: 'Cartão', termsNotice: 'Ao comprar, você concorda com os {terms} da plataforma.', termsOfService: 'Termos de Serviço',
    quotaInsufficient: 'Seu saldo é insuficiente para concluir esta tarefa. Recarregue antes de continuar.',
  },
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Dianzi sidebar and home copy. */
    dianzi: keyof typeof dictionaries.zh
  }
}
