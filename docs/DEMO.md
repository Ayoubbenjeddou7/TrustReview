# Script de démonstration (5 minutes)

La plateforme se présente comme en production : aucune page n'est prévue pour la démo.

- **Scénarios réussis** (section dédiée plus bas) : achat, avis vérifié, réponse du commerçant, retrait des gains, modération à 2 sur 3, validation d'un commerce.
- **Scénarios refusés** : ils se démontrent en direct, de deux façons :

- **par l'interface**, en utilisant le site comme le ferait un fraudeur (changer de wallet dans MetaMask, profiter d'un onglet resté ouvert). Le site ne bloque rien : c'est **le contrat** qui refuse ;
- **en contournant le site**, comme un attaquant qui appelle le contrat directement depuis un terminal. Le contrat refuse quand même : les règles ne dépendent pas de notre interface.

## Avant la soutenance (10 minutes avant)

Lancez ces 4 commandes dans le dossier `C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview` :

```bash
npm run chain           # terminal 1 (laisser ouvert)
npm run demo:reset      # terminal 2 (s'arrête seul ; le garder pour les commandes de la démo)
npm run dev:api         # terminal 3 (laisser ouvert)
npm run dev:web         # terminal 4 (laisser ouvert)
```

Ensuite :

- **MetaMask** : réseau *Hardhat Local* (31337), comptes #0 (Admin), #1 (Modérateur 1), #2 (Modérateur 2), #4 (Café Yasmine), #7 (Sarra) et #8 (Nour) importés. Effacez les données d'activité de chaque compte (MetaMask › Paramètres › loupe : « Clear activity tab data » ; selon la version, dans Avancé ou Developer tools).
- **Navigateur** : http://localhost:5174, connecté avec **#8 Nour**.
- **Terminal 5**, ouvert dans `TrustReview\blockchain` : préparez la console « attaquant » (voir plus bas) avant de commencer.
- **Plan B** si MetaMask pose problème : `npm run demo:refus` (10 refus du contrat), `npm run blocs`, `npm test`.

## Déroulé

| Temps | Qui | Action | Ce qu'on dit |
|-------|-----|--------|--------------|
| 0:00 | Ala Eddine | **Commerces** → **Café Yasmine** | « La moyenne est calculée par le contrat. Chaque avis affiche *Achat vérifié* et le montant payé. » |
| 0:20 | Ala Eddine | **Acheter** « Café crème » (0,004 ETH) → signer dans MetaMask | « Le paiement passe par le contrat : 98 % pour le commerçant, 2 % de commission. C'est la preuve d'achat. » |
| 0:50 | Ala Eddine | **Laisser un avis** → taper un numéro de téléphone | « Le site prévient : le texte sera public et définitif. » Retirer le numéro, choisir 4★, publier. |
| 1:20 | Ala Eddine | **Refus n° 1 : double avis par un onglet resté ouvert** (détail ci-dessous) | « Le site affichait encore le bouton, mais le contrat refuse : `AlreadyReviewed`. Un seul avis par achat. » |
| 1:50 | Ayoub | **Refus n° 2 : un autre wallet note l'achat de Nour** (détail ci-dessous) | « La session est celle de Nour, mais c'est Sarra qui signe. Le contrat ne connaît que l'adresse qui signe : `NotBuyer`. » |
| 2:20 | Ayoub | **Refus n° 3 : le commerçant achète chez lui** (détail ci-dessous) | « Le commerçant tente de s'auto-noter : `SelfPurchase`. » |
| 2:45 | Ayoub | **Refus n° 4 : on contourne le site** (console « attaquant », 3 ou 4 commandes) | « Même sans notre interface, le contrat refuse : `NotBuyer`, `InvalidRating`, `NotModerator`… Et voici toutes les fonctions du contrat : aucune ne supprime un avis. » |
| 3:30 | Ayoub | MetaMask → **#4 Café Yasmine**, se reconnecter → **Espace commerçant** → *Avis sans réponse* → répondre à l'avis de Nour | « Une seule réponse, elle aussi définitive. Le commerçant n'a aucun moyen de supprimer l'avis. » |
| 3:50 | Ahmed | MetaMask → **#1 Modérateur**, se reconnecter → **Modération** | « L'avis n° 4 a été masqué par 2 modérateurs sur 3 pour *Données personnelles*. Masqué, pas supprimé. » |
| 4:05 | Ahmed | **Vérifier un avis** → n° 4 → « afficher le texte conservé dans le contrat » | « Le navigateur lit le contrat directement : le texte existe toujours. » |
| 4:20 | Ahmed | Terminal : falsifier la base (commande ci-dessous) → **Vérifier** l'avis n° 1 | « 2 écarts : le site ment, la blockchain fait foi. » |
| 4:40 | Ahmed | `npm run indexer:rebuild` → revérifier | « La base n'est qu'une copie : reconstruite depuis les événements, tout redevient conforme. » |
| 4:55 | Ahmed | MetaMask → **#0 Admin** → **Administration** → valider « Pâtisserie Les Délices » | « L'admin valide les commerces, mais n'a aucun pouvoir sur les avis. » |

## Les scénarios réussis, pas à pas

Le cahier des charges demande au moins un scénario réussi. Les scénarios 1 et 2 sont le **scénario principal** ; les autres complètent si le temps le permet. Pour chacun, montrez **ce qui prouve que ça a marché**.

### Réussi n° 1 : un client achète (`buy`)

1. Connecté avec **#8 Nour**, page **Café Yasmine** → **Acheter** « Café crème » (0,004 ETH).
2. MetaMask affiche la transaction : 0,004 ETH vers le contrat (et non vers le commerçant). **Confirmer**.
3. **Preuves à montrer :**
   - le suivi passe par « En attente de votre signature », « Envoyée », « Minée », puis « **Confirmée sur la blockchain** », avec le hash de la transaction ;
   - le bandeau vert « **Achat n° X enregistré : 0,004 ETH** » s'affiche ;
   - le solde de Nour dans MetaMask a baissé de 0,004 ETH, plus un peu de gas ;
   - dans les statistiques du commerce, le nombre d'**Achats** a augmenté de 1.

> « Le paiement va au contrat, pas au commerçant : 98 % sont crédités au commerçant, 2 % à la plateforme. Cet achat est la preuve qui donne à Nour le droit de laisser un avis pendant 90 jours. »

### Réussi n° 2 : le client publie un avis vérifié (`writeReview`)

1. Cliquez **Laisser un avis** dans le bandeau vert (ou dans **Mes achats**), choisissez 4★ et écrivez un commentaire **sans donnée personnelle**.
2. **Publier sur la blockchain** → signer.
3. **Preuves à montrer :**
   - l'avis apparaît **en haut de la liste**, avec le badge vert « **Achat vérifié · 0,004 ETH** » ;
   - la **moyenne** et le **nombre d'avis** du commerce changent tout de suite : ils sont calculés par le contrat ;
   - la **répartition des notes** (colonne de droite) gagne une barre ;
   - le lien « **Vérifier sur la blockchain** » sous l'avis donne « identique à celui du contrat ».

> « L'avis est écrit dans le contrat, signé par le wallet de Nour. Personne ne pourra le supprimer. »

### Réussi n° 3 : le commerçant répond (`replyToReview`)

1. MetaMask → **#4 Café Yasmine**, puis **Se connecter avec 0x15d3…** → **Espace commerçant** → onglet *Avis sans réponse*.
2. Écrivez une réponse → **Répondre** → signer.
3. **Preuves à montrer :** l'avis disparaît de l'onglet *Avis sans réponse*, et la réponse s'affiche sous l'avis sur la page du commerce. Nour reçoit une notification, visible sur la cloche.

### Réussi n° 4 : le commerçant retire ses gains (`withdraw`)

1. **Espace commerçant** → encadré « Gains disponibles dans le contrat » → **Retirer vers mon wallet** → signer.
2. **Preuves à montrer :** le montant dans MetaMask augmente, et les gains disponibles tombent à 0.

> « Le contrat ne pousse jamais l'argent : chacun retire le sien. C'est le pull payment, qui protège contre la réentrance. »

### Réussi n° 5 : modération collective en direct (`voteHide`, quorum 2 sur 3)

1. Avec n'importe quel compte connecté, cliquez **Signaler** sous un avis, avec la raison « Hors sujet ».
2. MetaMask → **#1 Modérateur 1**, se connecter → **Modération** → **Voter pour masquer**. L'avis est **toujours visible**, avec « 1/2 vote ».
3. MetaMask → **#2 Modérateur 2**, se connecter → **Modération** → **Voter pour masquer**.
4. **Preuves à montrer :**
   - l'avis devient « **Avis masqué par la modération** » avec la raison publique ;
   - la **moyenne est recalculée** sans lui ;
   - l'onglet *Décisions publiques* liste la décision et les deux votants ;
   - **Vérifier un avis** montre que le texte est **toujours dans le contrat**.
5. Option : 2 votes « **rétablir** » le rendent de nouveau visible.

### Réussi n° 6 : l'administrateur valide un commerce (`approveShop`)

1. MetaMask → **#0 Admin**, se connecter → **Administration** → *Demandes* → **Valider** « Pâtisserie Les Délices ».
2. **Preuves à montrer :** le statut passe à **Actif**, et la pâtisserie apparaît dans **Commerces**.
3. Ensuite, dans *Plateforme et audit*, **Lancer l'audit** → « Base de données conforme à la blockchain ».

## Les refus en direct, pas à pas

### Refus n° 1 : double avis par un onglet resté ouvert (`AlreadyReviewed`)

Une situation réelle : le client a deux onglets ouverts.

1. **Avant de publier l'avis à 0:50**, ouvrez un **2ᵉ onglet** sur **Mes achats** et cliquez sur **Laisser un avis** pour le café crème. Laissez la fenêtre ouverte.
2. Revenez au 1ᵉʳ onglet et publiez l'avis normalement (étape 0:50).
3. Retournez dans le 2ᵉ onglet : la fenêtre est toujours ouverte. Choisissez 5★, écrivez « Deuxième avis », puis cliquez sur **Publier sur la blockchain**.
4. **Résultat** : « Refusée par le smart contract : AlreadyReviewed. Détecté lors de la simulation : rien n'a été envoyé à la blockchain ».

### Refus n° 2 : un autre wallet note l'achat de Nour (`NotBuyer`)

Un fraudeur utilise le compte de quelqu'un d'autre sur le site, mais signe avec son propre wallet.

1. Nour (#8) achète un **Cahier 200 pages** à la **Librairie El Kitab**, **sans laisser d'avis**. Il faut un autre commerce que Café Yasmine : Nour vient d'y noter le café crème, et la règle des 30 jours l'empêcherait de noter un 2ᵉ achat dans ce commerce.
2. **Connectez Sarra au site dans MetaMask.** MetaMask ne transmet au site que les comptes qui lui sont connectés : si vous sélectionnez seulement Sarra dans l'extension, le site reçoit toujours Nour, et c'est Nour qui signe (l'avis est alors accepté, normalement).
   - Ouvrez MetaMask sur l'onglet `localhost:5174`, sélectionnez **#7 Sarra**. Si MetaMask affiche « non connecté à ce site », cliquez sur **Connecter**.
   - Ou bien : icône de connexion du site (en haut de MetaMask) › **Comptes connectés** / **Connecter d'autres comptes** › cochez Sarra › valider, puis sélectionnez Sarra.
3. **Vérifiez avant de continuer** : le bandeau orange « Le compte MetaMask a changé … MetaMask signera avec 0x14dc…9955 » doit apparaître. **Ne cliquez pas** sur « Se connecter avec… » : la session doit rester celle de Nour. Sans bandeau, c'est encore Nour qui signe : refaites l'étape 2.
4. **Mes achats** (toujours ceux de Nour) → **Laisser un avis** sur le cahier. Le formulaire indique « signé par le wallet 0x14dc…9955 » : c'est bien Sarra. Choisissez 1★, écrivez « Faux avis », puis **Publier sur la blockchain**.
5. **Résultat** : « Refusée par le smart contract : NotBuyer ». L'interface croit que c'est Nour, mais le contrat vérifie `msg.sender`, et c'est Sarra qui signe.
6. Remettez MetaMask sur **#8 Nour** avant le refus n° 3.

### Refus n° 3 : le commerçant achète chez lui (`SelfPurchase`)

1. Toujours connecté au site en tant que Nour, passez MetaMask sur **#4 Café Yasmine**, **connecté au site** comme Sarra à l'étape 2 du refus n° 2. Le bandeau doit indiquer « MetaMask signera avec 0x15d3…6a65 ».
2. Page **Café Yasmine** → **Acheter** un produit.
3. **Résultat** : « Refusée par le smart contract : SelfPurchase. Un commerçant ne peut pas acheter dans son propre commerce (et donc pas s'auto-noter) ».
4. Pour la suite, cliquez sur **Se connecter avec 0x15d3…** dans le bandeau : vous êtes maintenant le commerçant.

### Refus n° 4 : l'attaquant contourne le site (console Hardhat)

**Préparation, avant la soutenance (terminal 5) :**

```bash
cd C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview\blockchain
npx hardhat console --network localhost
```

Collez ces 4 lignes **une par une**. Elles chargent le contrat et les comptes de test, et définissent `essai`, qui affiche proprement le refus :

```js
const { address } = JSON.parse((await import("node:fs")).readFileSync("../backend/src/chain/deployment.json", "utf8"))
const tr = await ethers.getContractAt("TrustReview", address)
const [admin, mod1, mod2, mod3, cafe, librairie, amine, sarra, nour] = await ethers.getSigners()
const essai = (appel) => appel.then(() => "ACCEPTÉ", (e) => "REFUSÉ par le contrat : " + (/custom error .(.*?)\(/.exec(e.message)?.[1] ?? e.message))
```

**Pendant la démo**, tapez les commandes une par une. `staticCall` exécute réellement le code du contrat, avec l'identité du compte choisi, sans envoyer de transaction :

```js
await essai(tr.connect(nour).writeReview.staticCall(1, 5, "Faux avis"))   // avis sans achat
// 'REFUSÉ par le contrat : NotBuyer'

await essai(tr.connect(amine).writeReview.staticCall(1, 5, "Encore un avis"))   // 2e avis sur le même achat
// 'REFUSÉ par le contrat : AlreadyReviewed'

await essai(tr.connect(sarra).writeReview.staticCall(5, 6, "Six étoiles"))   // note hors 1 à 5
// 'REFUSÉ par le contrat : InvalidRating'

await essai(tr.connect(cafe).editReview.staticCall(1, 5, "Avis réécrit"))   // modifier l'avis d'un autre
// 'REFUSÉ par le contrat : NotAuthor'

await essai(tr.connect(nour).voteHide.staticCall(1, 0, 1))   // masquer sans être modérateur
// 'REFUSÉ par le contrat : NotModerator'

await essai(tr.connect(nour).approveShop.staticCall(3))   // valider un commerce sans être admin
// 'REFUSÉ par le contrat : OwnableUnauthorizedAccount'

tr.interface.fragments.filter(f => f.type === "function" && f.stateMutability !== "view").map(f => f.name)
// toutes les fonctions qui modifient l'état : aucune ne supprime un avis
```

**Si le jury demande une vraie transaction, pas une simulation :** utilisez le compte #5 (Librairie), qui ne sert pas dans MetaMask.

```js
const tx = await tr.connect(librairie).writeReview(1, 5, "Faux avis")
const recu = await ethers.provider.getTransactionReceipt(tx.hash)
recu.status        // 0 → minée mais refusée par le contrat
recu.gasUsed       // ≈ 24 800 gas payés quand même (chapitre 4)
await tr.reviewCount()   // inchangé : aucun avis créé
```

Sur notre nœud local, une transaction refusée est **minée avec le statut 0** : l'état est annulé, mais le gas est consommé. Dans le site, MetaMask simule la transaction avant de l'envoyer, donc rien ne part.

## Falsifier la base (étape 4:20)

```bash
docker exec trustreview-db psql -U trustreview -d trustreview -c "UPDATE \"Review\" SET rating = 1, comment = 'Café infect' WHERE id = 1;"
```

## Questions probables

Voir [GUIDE-SOUTENANCE.md](GUIDE-SOUTENANCE.md#4-questions-probables-du-jury) et [MAITRISER-LE-PROJET.md](MAITRISER-LE-PROJET.md#14-questions--réponses).
