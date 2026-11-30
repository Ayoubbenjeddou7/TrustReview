# Script de démonstration (5 minutes)

## Avant la soutenance (10 minutes avant)

```bash
npm run chain           # terminal 1 (laisser ouvert)
npm run demo:reset      # terminal 2
npm run dev:api         # terminal 3
npm run dev:web         # terminal 4
```

- MetaMask : réseau *Hardhat Local* (31337), comptes #0, #1, #2, #4, #8 importés, historique effacé.
- Onglets ouverts : http://localhost:5174 (connecté avec le compte **#8 Nour**).
- Plan B si MetaMask pose problème : `npm run demo:refus` (10 refus du contrat) et `npm test`.

## Déroulé

| Temps | Qui | Action | Ce qu'on dit |
|-------|-----|--------|--------------|
| 0:00 | Ala Eddine | Page **Commerces** → **Café Yasmine** | « Moyenne calculée par le contrat ; chaque avis porte le badge *Achat vérifié* avec le montant payé. » |
| 0:30 | Ala Eddine | **Scénario refusé n° 1** : page **Scénarios refusés** → « Écrire un avis sans avoir acheté » | « Nour n'a rien acheté. La transaction est minée, puis le contrat la refuse : `NotBuyer`. Aucun état n'a changé. » |
| 1:00 | Ala Eddine | Café Yasmine → **Acheter** « Café crème » (0,004 ETH) → signer | « Le paiement passe par le contrat : 98 % au commerçant, 2 % de commission. C'est la preuve d'achat. » |
| 1:30 | Ala Eddine | **Laisser un avis** → taper un numéro de téléphone | « L'interface prévient : le texte sera public et définitif. » Retirer le numéro, 4★, publier. |
| 2:00 | Ala Eddine | **Scénario refusé n° 2** : « Laisser un deuxième avis sur le même achat » | « `AlreadyReviewed` : un seul avis par achat. » |
| 2:20 | Ayoub | MetaMask → compte **#4** (commerçant), se reconnecter → **Scénarios refusés** → « Acheter dans son propre commerce » | « `SelfPurchase` : impossible de s'auto-noter. » |
| 2:40 | Ayoub | **Espace commerçant** → *Avis sans réponse* → répondre à l'avis de Nour | « Une seule réponse, elle aussi définitive. Le commerçant n'a aucun bouton pour supprimer : la fonction n'existe pas. » Montrer la liste des fonctions en bas de *Scénarios refusés*. |
| 3:10 | Ayoub | Compte **#1** (modérateur) → **Modération** | « L'avis n° 4 a été masqué par 2 modérateurs sur 3 pour *Données personnelles*. Masqué, pas supprimé. » |
| 3:30 | Ahmed | **Vérifier un avis** → n° 4 → « afficher le texte conservé dans le contrat » | « Le navigateur lit le contrat directement : le texte existe toujours. » |
| 3:50 | Ahmed | Terminal : falsifier la base (commande ci-dessous) → **Vérifier** l'avis n° 1 | « 2 écarts détectés : le site ment, la blockchain fait foi. » |
| 4:20 | Ahmed | `npm run indexer:rebuild` → revérifier | « La base n'est qu'une copie : reconstruite depuis les événements, tout redevient conforme. » |
| 4:40 | Ahmed | Compte **#0** (admin) → **Administration** → valider « Pâtisserie Les Délices » | « L'admin valide les commerces, mais n'a aucun pouvoir sur les avis. » |

Falsification de la base (étape 3:50) :

```bash
docker exec trustreview-db psql -U trustreview -d trustreview -c "UPDATE \"Review\" SET rating = 1, comment = 'Café infect' WHERE id = 1;"
```

## Questions probables

Voir [GUIDE-SOUTENANCE.md](GUIDE-SOUTENANCE.md#questions-probables-du-jury).
