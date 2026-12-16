/** Account controls and home headings in the supported client languages. */
export const dictionaries = {
  zh: { login: '登录', register: '注册', wallet: '算力充值', close: '关闭', browser: '在浏览器中打开', heading: '今天想做点什么？', name: '点子开工', currency: 'USD',
    access: '登录点子开工账号，查看算力余额、充值和使用明细。', empty: '暂无消费记录', balance: '算力余额', profile: '个人资料', usage: '使用明细', logout: '退出登录', custom: '自定义算力', quote: '获取报价', pay: '确认下单', continue: '前往支付', failed: '无法同步，请在浏览器中打开', unknown: '订单状态未知，请先到钱包核对', retry: '重试',
  },
  en: { login: 'Sign in', register: 'Sign up', wallet: 'Top up credits', close: 'Close', browser: 'Open in browser', heading: 'What’s on your mind?', name: '点子开工', currency: 'USD',
    access: 'Sign in to view credits, top up and check usage.', empty: 'No usage yet', balance: 'Credits', profile: 'Profile', usage: 'Usage', logout: 'Sign out', custom: 'Custom credits', quote: 'Get quote', pay: 'Create order', continue: 'Pay now', failed: 'Sync failed. Open in browser.', unknown: 'Order status unknown. Check your wallet first.', retry: 'Retry',
  },
  ja: { login: 'ログイン', register: '新規登録', wallet: 'クレジットを追加', close: '閉じる', browser: 'ブラウザで開く', heading: '何を始めましょうか？', name: '点子开工', currency: 'USD',
    access: 'ログインして残高、チャージ、利用明細を確認できます。', empty: '利用履歴はありません', balance: '残高', profile: 'プロフィール', usage: '利用明細', logout: 'ログアウト', custom: '数量', quote: '見積もり', pay: '注文する', continue: '支払いへ', failed: '同期できません。ブラウザで開いてください', unknown: '注文状況をウォレットで確認してください', retry: '再試行',
  },
  es: { login: 'Iniciar sesión', register: 'Registrarse', wallet: 'Recargar créditos', close: 'Cerrar', browser: 'Abrir en el navegador', heading: '¿Qué tienes en mente?', name: '点子开工', currency: 'USD',
    access: 'Inicia sesión para ver tu saldo, recargar y consultar el uso.', empty: 'Sin consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Cerrar sesión', custom: 'Créditos', quote: 'Consultar precio', pay: 'Crear pedido', continue: 'Pagar', failed: 'No se pudo sincronizar. Abre el navegador.', unknown: 'Comprueba el pedido en tu cartera.', retry: 'Reintentar',
  },
  fr: { login: 'Connexion', register: 'Inscription', wallet: 'Recharger les crédits', close: 'Fermer', browser: 'Ouvrir dans le navigateur', heading: 'Une idée en tête ?', name: '点子开工', currency: 'USD',
    access: 'Connectez-vous pour consulter votre solde, recharger et suivre votre utilisation.', empty: 'Aucune utilisation', balance: 'Solde', profile: 'Profil', usage: 'Utilisation', logout: 'Déconnexion', custom: 'Crédits', quote: 'Voir le prix', pay: 'Commander', continue: 'Payer', failed: 'Échec de synchronisation. Ouvrez le navigateur.', unknown: 'Vérifiez la commande dans le portefeuille.', retry: 'Réessayer',
  },
  de: { login: 'Anmelden', register: 'Registrieren', wallet: 'Guthaben aufladen', close: 'Schließen', browser: 'Im Browser öffnen', heading: 'Was hast du vor?', name: '点子开工', currency: 'USD',
    access: 'Melde dich an, um Guthaben und Verbrauch zu sehen oder aufzuladen.', empty: 'Noch kein Verbrauch', balance: 'Guthaben', profile: 'Profil', usage: 'Verbrauch', logout: 'Abmelden', custom: 'Menge', quote: 'Preis prüfen', pay: 'Bestellen', continue: 'Bezahlen', failed: 'Synchronisierung fehlgeschlagen. Im Browser öffnen.', unknown: 'Bestellung in der Wallet prüfen.', retry: 'Erneut versuchen',
  },
  ru: { login: 'Войти', register: 'Регистрация', wallet: 'Пополнить баланс', close: 'Закрыть', browser: 'Открыть в браузере', heading: 'О чём поговорим?', name: '点子开工', currency: 'USD',
    access: 'Войдите, чтобы проверить баланс, пополнить счёт и посмотреть расходы.', empty: 'Нет расходов', balance: 'Баланс', profile: 'Профиль', usage: 'Расходы', logout: 'Выйти', custom: 'Сумма', quote: 'Узнать цену', pay: 'Создать заказ', continue: 'Оплатить', failed: 'Ошибка синхронизации. Откройте в браузере.', unknown: 'Проверьте заказ в кошельке.', retry: 'Повторить',
  },
  pt: { login: 'Entrar', register: 'Criar conta', wallet: 'Comprar créditos', close: 'Fechar', browser: 'Abrir no navegador', heading: 'O que você tem em mente?', name: '点子开工', currency: 'USD',
    access: 'Entre para consultar saldo, recargas e uso.', empty: 'Sem consumo', balance: 'Saldo', profile: 'Perfil', usage: 'Uso', logout: 'Sair', custom: 'Créditos', quote: 'Consultar preço', pay: 'Criar pedido', continue: 'Pagar', failed: 'Falha ao sincronizar. Abra no navegador.', unknown: 'Confira o pedido na carteira.', retry: 'Tentar de novo',
  },
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Dianzi sidebar and home copy. */
    dianzi: keyof typeof dictionaries.zh
  }
}
