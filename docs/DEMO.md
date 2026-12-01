# Script de démonstration

La démo tient en **4 scénarios, environ 3 minutes** : 2 réussis, puis 2 refus. Tout le reste est en [annexe](#annexe--scénarios-supplémentaires-en-cas-de-besoin), à utiliser seulement s'il reste du temps ou si le jury le demande.

**Règle d'or :** chaque fois que quelque chose se passe à l'écran, dites **qui** a décidé : jamais « le site », toujours **le contrat**.

---

## Avant la soutenance (10 minutes avant)

Dans le dossier `C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview` :

```bash
npm run chain           # terminal 1 (laisser ouvert)
npm run demo:reset      # terminal 2 (s'arrête seul)
npm run dev:api         # terminal 3 (laisser ouvert)
npm run dev:web         # terminal 4 (laisser ouvert)
```

- **MetaMask** : réseau *Hardhat Local* (31337), compte **#8 Nour** sélectionné, données d'activité effacées (Paramètres › loupe › « Clear activity tab data »).
- **Navigateur** : http://localhost:5174, connecté avec **#8 Nour**, sur la page **Café Yasmine**.
- **Terminal 5** : la console « attaquant » du refus n° 2 est **déjà prête** (voir ce refus).
- **Plan B** si MetaMask bloque : `npm run demo:refus`, puis `npm test`.

---

## Déroulé

| Temps | Scénario | Ce qu'on prouve |
|-------|----------|-----------------|
| 0:00 | **Réussi 1** : Nour achète un café crème | le **paiement** est la **preuve d'achat** |
| 0:40 | **Réussi 2** : Nour publie un avis vérifié | avis **lié au paiement**, **impossible à supprimer** |
| 1:30 | **Refus 1** : deuxième avis depuis un onglet resté ouvert | le **contrat** refuse, pas le site |
| 2:10 | **Refus 2** : un attaquant appelle le contrat sans le site | contourner l'interface **ne sert à rien** |
| 3:00 | Conclusion | |

---

## Réussi 1 : Nour achète un café crème (`buy`)

1. Page **Café Yasmine** → **Acheter** « Café crème » (0,004 ETH).
2. Dans MetaMask, montrez le destinataire, puis **Confirmer**.

**À dire :**
> « Nour achète un café crème. Regardez MetaMask : l'argent ne part **pas chez le commerçant**, il part **vers le contrat**. Nour **signe avec sa clé privée**. Le contrat vérifie le produit, le prix exact, et que Nour n'est pas le commerçant, puis il crédite **98 % au commerçant, 2 % à la plateforme**. Ce paiement devient **la preuve d'achat** : il donne à Nour le droit de laisser un avis. »

**Montrer :** le destinataire = **l'adresse du contrat** · « **Confirmée sur la blockchain** » avec le **hash de la transaction** · le bandeau vert « **Achat n° X enregistré** ».

---

## Réussi 2 : Nour publie un avis vérifié (`writeReview`)

1. **Préparation du refus 1, d'abord** : ouvrez un **2ᵉ onglet** sur **Mes achats** → **Laisser un avis** sur le café crème, et laissez la fenêtre ouverte. Revenez au 1ᵉʳ onglet.
2. **Laisser un avis** dans le bandeau vert. Tapez un **numéro de téléphone** : l'alerte apparaît. Retirez-le.
3. 4★, un commentaire, **Publier sur la blockchain** → signer.
4. Sur l'avis publié : **Vérifier sur la blockchain**.

**À dire :**
> « Le site prévient d'abord : le texte sera **public et définitif**, pas de **données personnelles**. Nour publie. Le contrat vérifie que **c'est bien l'acheteur** qui signe, que l'achat **n'a pas déjà d'avis**, que la note est **entre 1 et 5**. Le texte est stocké **dans le contrat**. À partir de maintenant, **personne ne peut le supprimer** : ni Nour, ni le commerçant, ni nous. Et n'importe qui peut le **vérifier** : le navigateur relit l'avis **directement dans le contrat**. »

**Montrer :** l'**alerte données personnelles** · le badge « **Achat vérifié · 0,004 ETH** » · la **moyenne** qui change · « **identique à celui du contrat** ».

---

## Refus 1 : un deuxième avis sur le même achat (`AlreadyReviewed`)

1. Allez dans le **2ᵉ onglet** préparé : la fenêtre d'avis est toujours ouverte.
2. 5★, « Deuxième avis », **Publier sur la blockchain**.
3. **Résultat** : « Refusée par le smart contract : **AlreadyReviewed** ».

**À dire :**
> « Maintenant, on essaie de tricher. Nour avait un deuxième onglet ouvert, et **le site la laisse écrire** un deuxième avis. Mais c'est **le contrat qui refuse** : **AlreadyReviewed**, **un seul avis par achat**. MetaMask a **simulé** la transaction avant de l'envoyer : **rien n'est parti**, rien n'a coûté. »

**Montrer :** le **nom de l'erreur**, qui vient **du contrat** · « **rien n'a été envoyé** ».

---

## Refus 2 : l'attaquant contourne le site (console Hardhat)

**Préparé avant la soutenance**, dans le terminal 5 :

```bash
cd C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview\blockchain
npx hardhat console --network localhost
```

puis ces 4 lignes, **une par une** :

```js
const { address } = JSON.parse((await import("node:fs")).readFileSync("../backend/src/chain/deployment.json", "utf8"))
const tr = await ethers.getContractAt("TrustReview", address)
const [admin, mod1, mod2, mod3, cafe, librairie, amine, sarra, nour] = await ethers.getSigners()
const essai = (appel) => appel.then(() => "ACCEPTÉ", (e) => "REFUSÉ par le contrat : " + (/custom error .(.*?)\(/.exec(e.message)?.[1] ?? e.message))
```

**Pendant la démo**, 3 commandes :

```js
await essai(tr.connect(sarra).writeReview.staticCall(6, 5, "Faux avis"))     // noter l'achat d'un autre → NotBuyer
await essai(tr.connect(sarra).writeReview.staticCall(5, 6, "Six étoiles"))   // 6 étoiles → InvalidRating
tr.interface.fragments.filter(f => f.type === "function" && f.stateMutability !== "view").map(f => f.name)
```

**À dire :**
> « Vous pourriez penser qu'on a juste **caché des boutons**. Alors **oublions le site** : j'appelle le contrat **directement**, comme un pirate. Sarra note un achat qui n'est pas le sien : **NotBuyer**, **pas d'avis sans achat**. Une note de **6 étoiles**, que le formulaire n'aurait jamais permise : **InvalidRating**. Et voici **toutes les fonctions** qui modifient le contrat : **aucune ne supprime un avis**. Les règles sont **dans le contrat**, pas dans notre interface. »

**Montrer :** « **REFUSÉ par le contrat** » sur chaque ligne · la liste des fonctions, **sans `delete`**.

> Si l'achat de Nour n'a pas le n° 6, remplacez 6 par le numéro affiché dans le bandeau « Achat n° X enregistré ».

---

## Conclusion (15 secondes)

> « En résumé : on ne peut **noter qu'après avoir payé**, **personne ne peut supprimer un avis**, même nous, et **n'importe qui peut vérifier** ce que le site affiche. Nos limites, on les assume : un commerçant peut payer depuis d'autres wallets, ce qui **lui coûte cher**, et la blockchain prouve **qui a écrit, pas que l'avis est vrai**. Merci, nous sommes prêts pour vos questions. »

Questions probables : voir [GUIDE-SOUTENANCE.md](GUIDE-SOUTENANCE.md#4-questions-probables-du-jury) et [MAITRISER-LE-PROJET.md](MAITRISER-LE-PROJET.md#14-questions--réponses).

---
---

# Annexe : scénarios supplémentaires (en cas de besoin)

À utiliser s'il reste du temps, ou pour répondre à une question du jury. Le plus convaincant à ajouter en premier : **la falsification de la base** (A1).

## A1. Falsification de la base, puis réparation

1. Dans le terminal 2 :

   ```bash
   docker exec trustreview-db psql -U trustreview -d trustreview -c "UPDATE \"Review\" SET rating = 1, comment = 'Café infect' WHERE id = 1;"
   ```

2. Rechargez la page **Café Yasmine** : l'avis n° 1 affiche maintenant 1★ « Café infect ».
3. **Vérifier un avis** → n° 1 → « **2 écarts** » (note et commentaire) en rouge.
4. Dans le terminal 2 : `npm run indexer:rebuild`.
5. Revérifiez l'avis n° 1 → « identique à celui du contrat ».

**À dire :**
> « Je joue un **administrateur malhonnête** qui modifie notre base en SQL. Le site affiche le faux avis. Mais n'importe qui peut cliquer *Vérifier* : le navigateur relit l'avis **dans le contrat** et compare : **deux écarts**. **Le site ment, la blockchain fait foi.** La base n'est qu'une copie : je la **reconstruis** depuis les événements du contrat. »

**Montrer :** la colonne « **Blockchain (lu par votre navigateur)** » · les **lignes rouges**.

## A2. Un autre wallet note l'achat de Nour dans le site (`NotBuyer`)

1. Nour achète un **Cahier 200 pages** à la **Librairie El Kitab**, sans avis (pas chez Café Yasmine : la règle des 30 jours bloquerait un 2ᵉ avis).
2. **Connectez Sarra au site dans MetaMask**, sinon MetaMask continue de signer avec Nour : MetaMask sur l'onglet `localhost:5174` → **#7 Sarra** → **Connecter** si « non connecté ».
3. Vérifiez le bandeau orange : « MetaMask signera avec 0x14dc…9955 ». **Ne cliquez pas** sur « Se connecter avec… ».
4. **Mes achats** → **Laisser un avis** sur le cahier (« signé par le wallet **0x14dc…** ») → **Publier**.
5. **Résultat** : **NotBuyer**. Remettez MetaMask sur **#8 Nour**.

**À dire :**
> « Sarra a volé la session de Nour sur notre site, mais elle **signe avec son propre wallet**. Le contrat ne connaît pas notre site : il ne connaît que **l'adresse qui signe**, msg.sender. **NotBuyer**. L'identité, c'est **la signature**, pas la session. »

## A3. Le commerçant achète chez lui (`SelfPurchase`)

1. MetaMask sur **#4 Café Yasmine**, **connecté au site** (comme Sarra) ; bandeau « 0x15d3…6a65 ».
2. Page **Café Yasmine** → **Acheter** → **SelfPurchase**.

**À dire :**
> « Le moyen le plus simple de se faire de faux avis, c'est **d'acheter chez soi**. Le contrat l'interdit : **SelfPurchase**. »

**Si on vous le demande :** avec d'autres wallets, c'est possible (attaque **Sybil**). Ça coûte **2 %** à chaque fois, il faut **30 jours** entre deux avis, et le montant est affiché.

## A4. Le commerçant répond à l'avis (`replyToReview`)

1. MetaMask → **#4 Café Yasmine** → **Se connecter avec 0x15d3…** → **Espace commerçant** → *Avis sans réponse*.
2. Écrivez une réponse → **Répondre** → signer.

**À dire :**
> « Le commerçant peut **répondre, une seule fois**, publiquement. Cherchez un bouton supprimer ou modifier : **il n'existe pas**, parce que **la fonction n'existe pas** dans le contrat. »

## A5. Le commerçant retire ses gains (`withdraw`)

**Espace commerçant** → « Gains disponibles dans le contrat » → **Retirer vers mon wallet** → signer.

**À dire :**
> « Les ventes ont été **créditées dans le contrat** ; c'est le commerçant qui **retire** son argent. Le contrat met son solde **à zéro avant d'envoyer** : protection contre la **réentrance** (chapitre 4). »

## A6. La modération à 2 sur 3 (`voteHide`)

**Version courte :** MetaMask → **#1 Modérateur**, se connecter → **Modération** → *Contenus masqués* : l'avis n° 4.

**Version en direct :**
1. **Signaler** un avis (raison « Hors sujet »).
2. **#1 Modérateur 1** → **Voter pour masquer** : l'avis reste **visible**, « 1/2 vote ».
3. **#2 Modérateur 2** → **Voter pour masquer** → l'avis est masqué.
4. **Vérifier un avis** → n° 4 → « afficher le texte conservé dans le contrat ».

**À dire :**
> « Un avis abusif n'est **jamais supprimé**. Il faut **deux modérateurs sur trois**, avec une **raison publique**, comme le quorum du PBFT. Les modérateurs sont **fixés au déploiement**, et la décision est **réversible**. Le texte masqué est **toujours dans le contrat** : votre navigateur vient de le lire. »

## A7. L'administrateur valide un commerce (`approveShop`)

1. MetaMask → **#0 Admin**, se connecter → **Administration** → *Demandes* → **Valider** « Pâtisserie Les Délices ».
2. *Plateforme et audit* → **Lancer l'audit** → « Base de données conforme à la blockchain ».

**À dire :**
> « Le seul pouvoir de l'administrateur : **valider les commerces**. Rien ne lui permet de **toucher à un avis**. Même l'admin est **limité par le contrat**. »

## A8. Autres refus dans la console (terminal 5)

```js
await essai(tr.connect(nour).writeReview.staticCall(1, 5, "Faux avis"))   // avis sans achat → NotBuyer
await essai(tr.connect(cafe).editReview.staticCall(1, 5, "Avis réécrit"))  // modifier l'avis d'un autre → NotAuthor
await essai(tr.connect(nour).voteHide.staticCall(1, 0, 1))                // masquer sans être modérateur → NotModerator
await essai(tr.connect(nour).approveShop.staticCall(3))                   // valider sans être admin → OwnableUnauthorizedAccount
```

**Si le jury demande « c'est une simulation, pas une vraie transaction ? » :** utilisez le compte #5, qui ne sert pas dans MetaMask.

```js
const tx = await tr.connect(librairie).writeReview(1, 5, "Faux avis")
const recu = await ethers.provider.getTransactionReceipt(tx.hash)
recu.status        // 0 → minée, mais refusée par le contrat
recu.gasUsed       // ≈ 24 800 gas payés quand même
await tr.reviewCount()   // inchangé
```

> « Voilà une **vraie transaction** : minée dans un bloc, avec le **statut 0**. Le contrat l'a annulée, aucun avis créé, mais **le gas a été payé** (chapitre 4). »

## Réponses rapides aux questions sur la démo

- **« Où se fait le hash affiché ? »** MetaMask signe la transaction ; son hash est le **Keccak-256 de la transaction signée**, recalculé par le nœud. Notre code ne le calcule pas, il s'en sert comme identifiant.
- **« Pourquoi le texte en clair et pas un hash ? »** Avec un hash, notre serveur pourrait **cacher le texte**. En clair dans le contrat, il **ne peut pas disparaître**. Le prix : plus de gas, et un texte public pour toujours, d'où l'alerte.
