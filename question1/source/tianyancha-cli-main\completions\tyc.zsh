#compdef tyc
# zsh completion for tyc
# Install: place this file on $fpath (e.g. ~/.config/zsh/completions/_tyc)

_tyc() {
    local -a _TOP _AUTH _COMPANY _EQUITY _ANNUAL _JUDICIAL _HISTORY _IP _LISTED _BUSINESS _DEV _NEWS _HUMAN _GROUP _SIMILAR _MONITOR _BATCH _RAW _DOSSIER _SEARCH _FMT _CHART

    _TOP=(auth version endpoints search company equity annual judicial history ip listed business dev news human group similar monitor batch raw dossier)
    _AUTH=(set check clear whoami rights sys-config)
    _SEARCH=(suggest company filters)
    _COMPANY=(detail base info snapshot realtime peer atlas phones pv suspected banner)
    _EQUITY=(shareholders branches invest control actual beneficiary change contribution stock-change reg-capital)
    _ANNUAL=(all list detail)
    _JUDICIAL=(case court-notice court-register court-announcement lawsuit litigation analysis lawsuit-stat case-num case-amount case-trends case-identity case-type case-reason case-location)
    _HISTORY=(commerce staff holders officer foreign-invest lawsuit court-register hearing executed human-legal human-holder human-officer human-positions)
    _IP=(patent trademark trademark-doc software copyright icp patent-stat trademark-stat)
    _LISTED=(base stock-basic stock-trend sec-basic corp-basic corp-contact corp-index top10 holding bonus core-theme equity-change issue share-structure senior-stat senior senior-all announcement ann-stat prospectus guarantee illegal financial financial-analysis pledge-trend pledge-ratio pledge-shareholder pledge-detail)
    _BUSINESS=(license license-history recruit recruit-stat weibo wechat bid check product-qc cert-qc double-check tax-credit taxpayer certificate cert-detail cert-chart cert-menu land purchase-land import-export standard ranking ranking-human announcement-report supply client debt-credit)
    _DEV=(financing team competitor investor business-line science-tech honor)
    _NEWS=(list hot sentiment-ratio sentiment-trend related-top human flash)
    _HUMAN=(detail risk partner office analysis employment)
    _GROUP=(tags list)
    _SIMILAR=(same-phone similar industry city related new hot)
    _MONITOR=(state check dynamic brief focus-list visitors)
    _BATCH=(record-list record-detail state example excel-list match dim-info export-fields)
    _RAW=(get post)
    _DOSSIER=(company human risk)
    _FMT=(json pretty md csv tsv yaml raw)
    _CHART=(ascii png html)

    local state line
    _arguments -C \
        '--token[X-AUTH-TOKEN]:token:' \
        '--tycid[X-TYCID]:uuid:' \
        '--fmt[output format]:format:($_FMT)' \
        '--chart[chart mode]:mode:($_CHART)' \
        '--png[PNG output]:path:_files' \
        '--verbose[verbose]' \
        '-v[verbose]' \
        '--debug[debug]' \
        '--rate[requests/sec]:rate:' \
        '--timeout[timeout]:seconds:' \
        '--retries[retries]:count:' \
        '1: :->group' \
        '2: :->action' \
        '*::arg:->args'

    case $state in
        group) _describe 'commands' _TOP ;;
        action)
            case $words[2] in
                auth) _describe 'auth action' _AUTH ;;
                search) _describe 'search action' _SEARCH ;;
                company) _describe 'company action' _COMPANY ;;
                equity) _describe 'equity action' _EQUITY ;;
                annual) _describe 'annual action' _ANNUAL ;;
                judicial) _describe 'judicial action' _JUDICIAL ;;
                history) _describe 'history action' _HISTORY ;;
                ip) _describe 'ip action' _IP ;;
                listed) _describe 'listed action' _LISTED ;;
                business) _describe 'business action' _BUSINESS ;;
                dev) _describe 'dev action' _DEV ;;
                news) _describe 'news action' _NEWS ;;
                human) _describe 'human action' _HUMAN ;;
                group) _describe 'group action' _GROUP ;;
                similar) _describe 'similar action' _SIMILAR ;;
                monitor) _describe 'monitor action' _MONITOR ;;
                batch) _describe 'batch action' _BATCH ;;
                raw) _describe 'raw action' _RAW ;;
                dossier) _describe 'dossier action' _DOSSIER ;;
            esac
            ;;
    esac
}

_tyc "$@"
