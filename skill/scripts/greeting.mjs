// Greeting a stranger by name, or not at all.
//
// This is an allowlist, not a filter, and that is the whole point. An earlier version
// accepted any all-letter mailbox that was not a known role word. Turned loose on
// business listings it produced 211 named greetings, nearly all wrong: "Hi
// Northgatedanceschool", "Hi Citywidepianos", "Hi Receptionist", "Hi President",
// "Hi Dance", "Hi Contactus". The allowlist took that to 34, all genuine.
//
// The costs are not symmetric, which is the whole argument. "Hi there" to a real person
// reads as a normal email and loses nothing. "Hi Thebrooklyndancecenters" tells the
// reader a machine wrote it, in the first two words, and no finding further down the
// message recovers from that.
//
// Four laws, each one a mistake already made:
//
//   1. A name is used only when the mailbox token IS a known first name.
//   2. Never greet a company, band or act by its name. A band name is not a person, so
//      "Hi Killer's Car Records" is the same mistake wearing different clothes.
//   3. Never put a person's first name on a mailbox that is not provably theirs.
//      "Hi Richard" to Richard's agent Will ends the read.
//   4. Never misspell a name you could have read correctly. frank@francinebramleypr.com
//      trades as Francine Bramley PR, so the owner almost certainly spells it Francine,
//      and "Hi Frank" misspells it in the first two words. Use the mailbox spelling only
//      when the name is absent from the domain, or the domain opens on the same four
//      letters: that is what one name spelled two ways looks like, and what an
//      unrelated domain (chris@sofasongs.com) never does.
//
// Add names for your own market with addNames(): the list is Anglophone-heavy and a
// correct name you do not recognise still gets "there", which is safe but wasteful.

const FIRST_NAMES = new Set(`
aaron abbey abby abdul abe abigail ace adam adrian adriana aidan aiden ailsa aimee aisha alan
alana albert alberto alec alejandro alex alexa alexander alexandra alexis alfred ali alice
alicia alisha alison alissa allan allen allie allison alma alondra alvin alyssa amanda amber
amelia amy ana anastasia andre andrea andres andrew andy angel angela angelica angelo angie
anita ann anna annabel anne annette annie anthony antoine antonio april archie ariana arianna
ariel arjun arlene armando arnold art arthur asha ashleigh ashley ashton astrid aubrey audra
audrey august austin autumn ava avery barbara barry beatrice becky belinda ben benjamin bennett
bernard bernice bert bertha beth bethany betsy betty beverly bianca bill billie billy blair
blake bob bobbie bobby bonnie boyd brad bradley brady brandi brandon brandy breanna brenda
brendan brennan brent bret brett brian brianna bridget brittany brock brooke bruce bryan bryce
bryon buzz cal caleb callum calvin cameron camille candace candice cara carl carla carlos carmen
carol carole caroline carolyn carrie carson casey cassandra cassie catherine cathy cecil cecilia
cedric celeste celia chad chance chandler charlene charles charlie charlotte chase chelsea
cheryl chester cheyenne chip chloe chris christa christian christina christine christopher chuck
cindy claire clara clare clarence clark claude claudia clay clayton clement cliff clifford clint
clinton clyde cody colby cole coleen colin colleen collin conner connie connor conrad constance
conway cora corey cornelius cory courtney craig cristina crystal curtis cynthia daisy dakota
dale dallas dalton damian damien damon dan dana dane daniel danielle danny dante daphne darcy
daren darin dario darla darlene darnell darrell darren darryl daryl dave david davis dawn dean
deanna debbie deborah debra declan dee deepak deirdre delia delores demetrius denis denise
dennis denny derek derrick desiree devin devon dexter diana diane dianne diego dillon dina dion
dirk dolores dominic dominique don donald donna donnie donovan dora doreen doris dorothy doug
douglas drew duane duncan dustin dwayne dwight dylan earl earnest eddie eden edgar edith edmund
edna eduardo edward edwin eileen elaine eleanor elena eli elias elijah elisa elise eliza
elizabeth ella ellen ellie elliot elliott ellis elmer eloise elsa elsie elton elvira emanuel
emil emile emily emma emmanuel emmett enrique eric erica erik erika erin ernest ernesto errol
ervin esther ethan ethel eugene eunice eva evan evelyn everett faith fay faye felicia felipe
felix fernando fiona flora florence floyd forrest frances francesca francis francisco frank
franklin fred freda freddie frederick gabriel gabriela gabrielle gail gary gavin gayle gene
geneva genevieve geoff geoffrey george georgia gerald geraldine gerard gerry gil gilbert gina
ginger giovanni glen glenda glenn gloria gordon grace graham grant greg gregory gretchen griffin
guadalupe guillermo gus guy gwen gwendolyn hailey hal haley hank hanna hannah harold harriet
harrison harry harvey hattie hayden hayley hazel heath heather hector heidi helen helena henry
herbert herman hilary hilda hollis holly homer hope horace howard hubert hugh hugo hunter ian
ida ignacio imogen ina ines ingrid irene iris irma irvin irving isaac isabel isabella isabelle
ismael israel ivan ivy jack jackie jackson jacob jacqueline jade jaime jake jamal james jamie
jan jane janelle janet janice janine jared jasmine jason jasper javier jay jayne jean jeanette
jeanne jed jeff jeffery jeffrey jenna jennifer jenny jeremiah jeremy jermaine jerome jerry jesse
jessica jessie jesus jill jillian jim jimmie jimmy jo joan joann joanna joanne joaquin jocelyn
jodi jodie jody joe joel joey johanna john johnathan johnnie johnny jolene jon jonathan jonathon
jordan jorge jose joseph josephine josh joshua josiah joy joyce juan juanita judith judy jules
julia julian juliana julie juliet julio june justin justine kaitlin kaitlyn kaleb kara karen
kari karin karl karla kate katelyn katherine kathleen kathryn kathy katie katrina kay kayla
keith kelley kelli kellie kelly kelsey ken kendall kendra kenneth kenny kent kerry kevin kim
kimberley kimberly kip kiran kirk kirsten kristen kristi kristin kristina kristine kristy
krystal kurt kyle kylie lacey lamar lana lance larry latoya laura lauren laurence laurie
lawrence leah lee leigh leila lena leo leon leonard leroy les lesley leslie lester leticia levi
lewis liam lila lillian lily linda lindsay lindsey lionel lisa liv lloyd logan lois lola lon
loren lorena lorenzo loretta lori lorna lorraine lou louis louise lourdes lowell lucas lucia
lucille lucinda lucy luis luke lula luther lydia lyle lynda lynn lynne mabel mable mack madeline
madison mae maggie malcolm mallory mamie mandy manuel marc marcel marcia marco marcos marcus
margaret margarita marge margie maria mariah marian marianne maribel marie marilyn marion marisa
marisol maritza marjorie mark marla marlene marlon marsha marshall marta martha martin marty
marvin mary maryann mason mathew matt matthew mattie maureen maurice max maxine maxwell may maya
meera megan meghan melanie melinda melissa melody melvin mercedes meredith merle mia micah
michael micheal michele michelle mickey miguel mike mildred miles milton mindy minnie miranda
miriam misty mitchell moe moira mollie molly mona monica monique morgan morris moses muriel
murray myra myron myrtle nadia nancy naomi nat natalia natalie natasha nate nathan nathaniel
neal ned neil nelda nell nellie nelson nestor nettie neva niall nicholas nick nicolas nicole
nigel nikhil nikki nina noah noel noor nora norma norman octavia odell ola olga olive oliver
olivia ollie omar omid opal ora orlando oscar otis otto owen pablo paige pam pamela pat patricia
patrick patsy patti patty paul paula paulette pauline pearl pedro peggy penny percy perry pete
peter petra phil philip phillip phoebe phyllis pierre polly preston priscilla priya queen
quentin quincy rachael rachel rafael rahul ralph ramon ramona randall randi randolph randy
raquel raul ravi ray raymond rebecca rebekah reed regina reginald rena rene renee reuben rex
rhonda ricardo richard rick rickey ricky rita rob robbie robert roberta roberto robin robyn
rochelle rod rodney rodolfo roger roland rolando roman romona ron ronald ronnie rory rosa
rosalie rosalind rose rosemarie rosemary rosie ross roxanne roy royce ruben ruby rudolph rudy
rufus russell rusty ruth ryan sabrina sadie sal sally salvador sam samantha samuel sandra sandy
sanjay santiago santos sara sarah sasha saul scott seamus sean sebastian selena serena sergio
seth shane shannon shari sharon shaun shawn sheila shelby shelley shelly sherman sherri sherry
sheryl shirley sid sidney sierra silvia simon simone siobhan sofia solomon sonia sonja sonya
sophia sophie spencer stacey stacie stacy stan stanley stella stephanie stephen sterling steve
steven stewart stuart sue summer susan susana susanne suzanne sybil sydney sylvia tabitha tad
tami tammy tania tanya tara tasha taylor ted terence teresa teri terrance terrell terrence terri
terry tess thelma theodore theresa thomas tia tiffany tim timothy tina toby todd tom tomas
tommie tommy toni tony tonya tracey traci tracy travis trent trevor tricia trina trisha tristan
troy trudy tyler tyrone ursula valentina valerie van vanessa vaughn velma vera verna vernon
veronica vicki vickie vicky victor victoria vida vince vincent viola violet virgil virginia
vivian wade wallace walt walter wanda ward warren wayne wendell wendy werner wes wesley whitney
wilbert wilbur wiley wilford wilfred will willard william willie willis wilma wilson winifred
winston wyatt xavier yolanda young yvette yvonne zachary zachery zane zeke zoe
`.split(/\s+/).filter(Boolean))

/** Role accounts. A business listing is a role account far more often than a person. */
const ROLE = /^(info|contact|contactus|hello|hi|admin|administrator|office|officemanager|mail|email|enquiries|inquiries|enquiry|inquiry|sales|support|help|team|studio|studios|studiomanager|bookings?|booking|band|music|general|reception|receptionist|frontdesk|accounts|billing|invoice|press|media|promo|promotions|pr|marketing|web|webmaster|service|services|customerservice|noreply|no-reply|donotreply|schedule|scheduling|lessons|rentals|rental|repair|repairs|shop|store|sound|audio|record|records|recording|mastering|mix|mixing|manager|management|mgmt|owner|staff|all|everyone|hey|ask|talk|connect|reachus|getintouch|letstalk|new|order|orders|parts|tech|president|director|chair|chairman|secretary|treasurer|principal|dean|coordinator|registrar|boxoffice|tickets|events|programs|programme|programmes|education|outreach|volunteer|membership|development|operations|production|dance|school|academy|gallery|artgallery|visualarts|arts|workshop|notes|welisten|guestexperience|center|centre|theatre|theater|museum|club|clubs)$/i

/** Third-party mailboxes: an agent, a label, a manager or a vendor, never the prospect. */
const THIRD_PARTY_LOCAL = /^(booking|bookings|press|publicity|pr|radio|promo|promos|licensing|sync|legal|management|mgmt|agent|label|distribution|royalties|accounts|billing|invoice|webmaster|abuse|postmaster|hostmaster|privacy|dmca|dpo|security|careers|jobs|recruiting|unsubscribe|donotreply|noreply|no-reply|mailer-daemon|bounce|info|contact|hello|admin|support|sales|office|enquiries|inquiries)$/i

/**
 * A gatekeeper is identified by the domain too, not just the mailbox.
 * will@brightlineagency.com passes every local-part filter and belongs to an agent.
 */
const GATEKEEPER_DOMAIN = /(agency|management|mgmt|talent|booking|records|entertainment|publicity|publishing|artists|roster)\./i

/** Institutions: they own their domain, have IT, and buy through procurement. */
const INSTITUTION = /\.(edu|gov|mil)$|\.(k12|ac|gc)\./i

/**
 * Genuine two-letter given names. The length floor exists to reject mailbox fragments,
 * not short names, and "Hi there" to a Jo is a small waste where "Hi Jo" is correct.
 * Deliberately short and curated: initials are NOT included, because "pj@" is as likely
 * to be a company as a person, and anything colliding with a role word (dj, pr, hr) is
 * excluded by the role test regardless.
 */
const SHORT_NAMES = new Set(['jo', 'al', 'ed', 'bo', 'ty', 'cy', 'vi', 'mo', 'su', 'di', 'ng', 'li', 'xi', 'yu', 'an', 'bea'])

export function addNames(list) {
  for (const n of list) FIRST_NAMES.add(String(n).trim().toLowerCase())
  return FIRST_NAMES.size
}

export const isFirstName = (t) => FIRST_NAMES.has(String(t || '').trim().toLowerCase())

/**
 * The greeting for an address, and why.
 * `subjectName` is the prospect's own name as recorded (person, act or company); it is
 * used to refuse a greeting that is really the company's name, and to spot law 4.
 */
export function greetingFor(address, subjectName = '') {
  const a = String(address || '').trim().toLowerCase()
  const [local = '', domain = ''] = a.split('@')
  const fallback = (why) => ({ greeting: 'there', name: '', byName: false, why })

  if (!local || !domain) return fallback('no usable address')
  if (INSTITUTION.test(domain)) return fallback('an institutional domain: not a prospect for cold outreach')
  if (THIRD_PARTY_LOCAL.test(local.split(/[.\-_+0-9]/)[0]) || THIRD_PARTY_LOCAL.test(local)) {
    return fallback('a role or third-party mailbox, so there is no one person to name')
  }
  const gatekeeper = GATEKEEPER_DOMAIN.test(domain)

  const token = local.split(/[._\-+0-9]/)[0]
  const shortOk = token.length === 2 && SHORT_NAMES.has(token)
  if (!token || token.length > 12 || (token.length < 3 && !shortOk)) return fallback('mailbox token is not a plausible first name')
  if (ROLE.test(token) || !/^[a-z]+$/.test(token)) return fallback('a role word or not a plain name')
  if (!FIRST_NAMES.has(token) && !shortOk) return fallback(`"${token}" is not in the first-name allowlist, so it may be a company or a trade`)

  const subject = String(subjectName || '').trim().toLowerCase()
  if (subject && token === subject) {
    return fallback('the mailbox token is the act or company name, not a person')
  }
  // Law 4: a domain that spells the name differently.
  const bare = domain.split('.')[0].replace(/[^a-z]/g, '')
  if (bare && !bare.includes(token) && bare.slice(0, 4) === token.slice(0, 4)) {
    return fallback(`the domain "${domain}" seems to spell this name differently, and misspelling it is worse than not using it`)
  }
  const name = token[0].toUpperCase() + token.slice(1)
  if (gatekeeper) {
    return { greeting: name, name, byName: true, gatekeeper: true, why: 'a person at what looks like an agency or management company: greet them, and never use the artist or client name here' }
  }
  return { greeting: name, name, byName: true, why: 'the mailbox token is a known first name and the domain does not contradict it' }
}

export const greet = (address, subjectName) => greetingFor(address, subjectName).greeting
