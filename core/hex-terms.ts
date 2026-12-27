/**
 * Words the Hex filter must know besides its word list (docs/HEX.md): technical English a developer says inside Spanish, with how a
 * Spanish speaker says the ones that are not read as written, and everyday words the list lacks. Only the filter reads this: a term
 * here is never taught to Hex. `term=sound|sound`, the sound in Spanish letters.
 */
const TERMS = `
accordion alert alias android angular ansible any=eni api array=arrai|arrei async=eisinc|asinc await=aueit aws azure babel backend=baquen|baquend
backlog=baclog backoff=bacof backup=bacap bash=bach batch=bach benchmark=benchmarc binary=bainari bitbucket=bitbaquet blog bluetooth=blutuz bool
boolean=bulian bot bootstrap=butstrap branch=branch|branc breakpoint=breicpoin browser=brauser bucket=baquet buffer=bafer bug=bag build=bild bun=ban
bundle=bandel button=baton byte=bait cache=cach|caché callback=colbac canvas=canvas checkbox=checbox checkout=checaut cherry=cherri chrome=crom chunk=chanc class
claude=clod cli client=claient clone=clon cloud=claud cloudflare=claudfler cluster=claster codex commit=comit component compose=compous config cookie=cuqui
copilot=copailot copy cors cpu cron css csv=ceseuve cursor=curser dashboard=dasbord|dachbor dark=darc database=databeis dataset debounce=debauns debug=dibag|debag debugger=dibaguer
deno deploy=deploi|diploi dev developer=developer diff=dif django=yango dns docker=doquer dockerfile=doquerfail dom domain=domein download=daunloud downtime=dauntaim draft=draf driver=draiver
dropdown=dropdaun dump=damp email=imeil embedding=embedin embeddings=embedins endpoint=enpoin|endpoin endpoints=enpoins engine=enyin enter env=enf enum=inum error eslint=eslin ethernet event excel express exprés=exprés
fallback=folbac fastapi=fastapi fastify=fastifai feature=ficher feedback=fidbac fetch=fech figma file=fail filter firebase=fairbeis firefox=fairfox firewall=fairuol fix flag=flag flask=flasc flex float=flout folder framework=freimuorc
frontend=fronten|fronend front full=ful gateway=gueituei git=guit github=guitjab|guijab gitlab=guitlab go=gou golang=golan google=gugel gpu grafana graphql grid=grid grpc hash=jach
header=jeder heroku=jeroku hook=juk|juc hooks=juks|jucs host=jost hosting=jostin hotfix=jotfix hover=jover html=acheteemeele http=achetetepe https hub=jab icon id iframe=aifreim image import index=index input=imput insert
issue=ishu|isiu issues=ishus|isius interface=interfeis iterator java=yava javascript=yavascrip jenkins=yenquins jest=yest jira=yira job=yob jobs=yobs join=yoin json=yeison|yison jwt kafka=cafca kernel=quernel key=qui|qi kubernetes=cubernetes|cubernetis
lambda laravel layout=leiaut|leaut library=laibrari lint=lin linter=linter linux=linux listener=lisener loader=louder localhost=localjost lock=loc log=log logger=loguer login=loguin logout=logaut logs=logs loop=lup machine
mac main=mein markdown=marcdaun marketing master=master memory merge=merch|merye mermaid middleware=midelguer|midelwer mock=moc mongo mongodb monitor monorepo=monorrepo mutex=miutex mysql=maiescuel namespace=neimespeis
netlify=netlifai network=netuorc next node=noud|nod nodejs notion=noushon npm=enepeeme null=nul nullable nginx=enyinex|enyinx oauth=ouauz object offline=oflain online=onlain opencode=opencoud openai option=opshon orm output=autput override=overraid
package=paquech padding=padin parquet=parquet parser=parser parse=pars patch=pach path=paz|pat payload=peiloud performance pipeline=paiplain pixel placeholder=pleisjolder plugin=plaguin|plugin podcast pool=pul popup=popap port postgres=posgres|postgres postgresql postman
prettier=pritier preview=previu primary print prisma=prisma production profile prometheus=prometeus prompt=promp promise=promis props prop proxy=proxi pull=pul push=puch|pus python=paiton|paizon query=cueri queue=quiu queues=quius
rabbitmq rails=reils ram random=random rate=reit react=riact|react readme=ridmi|ridme rebase=ribeis redis=redis|reddis redux=ridax refactor=refactor refresh=rifresh regex=reyex release=rilis|relis releases=rilises remix render=render renderer replica repo repos request=ricuest|requés requests=ricuests reset=riset|reset
response=respons rest retry=ritrai review=reviu rollback=rolbac|roulbac root=rut route=rut router=ruter rss ruby=rubi runner=raner runtime=rantaim rust=rast safari sandbox=sanbox schema=esquima script=escrip|script scroll=escrol|scrol sdk select server=server|serber session=seshon set shell=shel|chel
sidebar=saidbar skill=esquil skills=esquils slack=eslac slot=eslot slider=eslaider snapshot=esnapchot|snapchot snippet=esnipet socket=soquet software=softuer sort spinner=espiner spam=espam split=esplit sprint=esprin|sprint spring=esprin sql=escuel|sicuel sqlite=escuelait ssh=eseseache ssl=eseseele stack=estac staging=esteiyin|steiyin standup=estandap
stash=estach state=esteit status=estatus storage=estorech store=estor stream=estrim streaming=estrimin string=estrin|estring stripe=estraip style=estail submit=sabmit subnet svelte swagger=suaguer swift switch=suich tab=tab tag=tag tags=tags tailwind=teiluin|teilwin task=tasc terminal terraform=terraform
test=test tests=tests testing=testin thread=zred|tred threads=zreds|treds throttle=zrotel ticket=tiquet timeout=taimaut timer=taimer timestamp=taimstamp toast=toust toggle=toguel token=token|touquen tokens=tokens|touquens toolbar=tulbar tooltip=tultip trigger=triguer tunnel=tanel tuple typescript=taipescrip|taiscrip ubuntu ui=iuai|ui
undefined=andefain unit=iunit update=apdeit upload=aploud upstream=apstrim url=urele user=iuser username=iuserneim utf uuid=uuide|uuid ux validator vector vercel=versel view=viu viewport vite=vait vitest=vaitest volume vpn vram vscode vue=viu wasm web webhook=uebjuk|uebjuc webhooks=uebjuks|uebjucs webpack=uebpac websocket=uebsoquet websockets
whisper=uisper widget=uidyet wifi=uifi|guaifai windows=uindous wordpress=uorpres worker=uorquer workers=uorquers workflow=uorcflou workspace=uorspeis wrapper=raper yaml=yamel yarn=yarn youtube=yutub zip zod=zod zsh`

/** More English said in development talk whose Spanish sound helps nobody: known, never compared. */
const KNOWN_ENGLISH = `
access account add agent agents append apply archive argument arguments assert asset assets at attribute auto available bar base best better big block body bottom break bridge bulk business button buttons by call calls cancel card cards case catch chain change changes channel char chart chat check checks children clean clear click close column columns command commands comment company constraint
container containers content context control controller core count coverage create created custom customer daemon data date day deadline deep default delay delete deleted demo dependency desktop detail device disable disk document done double down drag drive drop dry dynamic edge edit editor empty enable end entity entry environment events every exit explain export external extra
fail failed false family fast field fields files first fixed fixture focus font footer force form format forward found frame free from full function gap general generator get global graph green group guard guest guide handler hard head headless heap height help helper hidden high history home hot idle inbox info inline inner instance int integer item items iterable
kill label lambda landing large last latest layer lead leak left legacy length level light limit line link links list live local logo long loose low mail manager manual map mapping master match max medium member merge message messages metadata method metrics middle migration min minor missing mobile mode model module move multi name names native nested new night note number
old open order origin outer over owner page pages panel parent partial password paste path pending pick pin plan platform play policy popover power preset pretty priority private process product profile progress project protocol provider public publish purge quality quick quota rank raw read reader ready real record records red reducer region registry reject relay reload remote remove rename repeat report repository
resize resource restart restore result results return reverse right role roles round robin row rows rule rules run running safe sample save scale scan scheduler scope score screen search second section secret secrets security seed segment send sender session settings setup shared sheet shift short show side sign signal silent simple single site size sleep slow small smart snap social soft source space speed stable staff stage start starter static stats
step steps still stop strict strong sub success suite summary super support sync system table target team template text theme time tiny title tool tools top total touch trace track traffic transaction tree true type types typing unique unknown unlock unset updated url user users vacuum valid value values version video viewer virtual wait warning warnings watch watcher web wide width wiki window wizard word words work wrap write yes zero zone`

/** Everyday words, abbreviations, names and letters said alone: not mistakes, and nothing to compare by sound. */
const EVERYDAY = `
pochado jo güey parce nomás checa pod rack avif webp cpp scrapear scrapeando milisegundo milisegundos modal copy ok okey okay eh ah uh um hmm mm ey uf uy ay oh aja ajá jaja jeje pues porfa porfi finde peli profe insti compi bici boli cole tele wasap whatsapp guasap telegram gmail gigas gigabytes megabytes gb mb kb tb ms px km kg cm mm nvme ssd usb hdmi pdf jpg png gif svg mp3 mp4 mkv wav txt doc docx xls xlsx ppt
ia ai llm llms gpt chatgpt seo ssr spa crm erp qa kpi kpis roi iva irpf dni nie nif cif iban pin sms iphone ipad kindle netflix spotify amazon apple microsoft samsung xiaomi twitter linkedin instagram facebook reddit tiktok zoom teams meet discord trello asana outlook bizum paypal visa
backends frontends commits branches merges deploys endpoints pulls prs pr mr rc eof io os ip ips tcp udp tls ftp sftp ide ides gui tui url urls uri uris apis sdks csvs jsons ids utils util src lib libs cmd ctrl alt esc exe bin tmp async sync auth init args arg param params func impl deps dep dir dirs num str int ref refs repl
subcarpeta subcarpetas mockup mockups wireframe hetzner dockerizar cacheo cachea cachear cacheas cacheado cacheada cacheamos deprecado deprecada deprecados deprecadas cuantizado cuantizada cuantizados refactoriza refactorizar refactorizado refactorización parsear parsea parseado renderiza renderizar renderizado autocompletado autocompletar
sobredimensionada sobredimensionado metadatos hashear hashea tokenizar tokenización serializar deserializar serializa instancia instanciar multiplataforma ciberseguridad videollamada videollamadas videollamar teletrabajo teletrabajar microservicio microservicios backendero frontender devops scrum kanban standups dailies daily sprints onboarding offboarding freelance freelancer startup startups coworking crowdfunding
fisio podólogo cumple cumples tupper tuppers súper guay mola molan mogollón flipar flipo flipa curro currar curra currando currante pillar pilla pillo pillas petar peta petado petó petar chungo chunga mazo chulo chula cutre friki frikis majo maja quedona rayar rayado
app apps blogs podcasts tablet tablets online offline software hardware smartphone router routers streaming backup backups`

const NAMES = `ainhoa aitana aitor alba alejandro amaia amaya amparo andrea andres ane anselmo arantxa asier begoña berta borja bruno carla celia clara claudia cristian daniela david diego edu eneko enrique esther fran gael gorka hugo iker imanol inaki iñaki inés irene iria itziar ivan jaime javi jordi jorge josé juan julia julio jon laia lara leire lucas lucía luis maite manu marcos maría mario marta mateo mikel miren mónica nacho naiara nerea nico noa noelia nora nuria olalla óscar pablo paco pau paula pepe pilar quique rafa ramón raquel rocío rosa rubén sandra sara sergio silvia sofía sonia teo tomás unai vera víctor xavi xavier yolanda zaida
madrid barcelona valencia sevilla bilbao zaragoza málaga murcia vigo gijón donostia granada córdoba españa francia italia alemania portugal europa méxico argentina colombia chile perú`

export interface Technical {
  readonly term: string
  readonly sounds: readonly string[]
}

export const TECHNICAL: readonly Technical[] = TERMS.trim().split(/\s+/).map((item) => {
  const [term, sounds] = item.split("=") as [string, string | undefined]
  return { term, sounds: sounds ? sounds.split("|") : [term] }
})

export const EVERYDAY_WORDS: readonly string[] = [...KNOWN_ENGLISH.trim().split(/\s+/), ...EVERYDAY.trim().split(/\s+/), ...NAMES.trim().split(/\s+/)]
