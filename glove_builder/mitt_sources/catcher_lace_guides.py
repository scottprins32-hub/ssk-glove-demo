"""Visible ribbon edges and short occluded continuations on the same SBN 044 plate."""

# Front to back at each crossing. Each group is clipped to the actual dyed
# leather in the photo. The hidden path joins the two photographed lips.
POLSGROUP = [
    (
        "Pols · bovenste dwarsveter",
        "M 174 751 C 181 757 184 764 195 769 C 207 773 222 769 235 764 L 240 772 C 222 784 216 785 208 785 C 192 787 178 778 173 767 Z",
    ),
    (
        "Pols · onderste veter",
        "M 190 729 L 211 729 C 206 748 205 757 211 769 C 214 778 220 788 227 794 L 222 806 L 202 805 C 195 789 188 777 188 766 Z",
    ),
]
DORSAL_UNDER = "M 441 814 L 458 814 C 454 825 445 844 438 854 L 418 854 C 426 841 434 827 441 814 Z"
DORSAL_X = [
    (
        "Pols bij logo · bovenste dwarsveter",
        "M 390 798 L 407 795 C 416 811 425 819 435 827 C 445 836 460 846 474 853 L 475 867 L 457 869 C 447 858 438 851 426 841 C 417 833 409 826 402 819 L 392 813 Z",
    ),
    ("Pols bij logo · achterste veter", None),
]
# The cut ends taper. These are the visible outer edges of the entire knot
# in registered pinky coordinates, including the dark leather in its folds.
PINKY_KNOT = (
    "M 815 324 C 823 320 826 330 825 348 C 825 369 826 382 829 393 "
    "C 841 399 848 410 848 420 C 848 434 843 450 834 457 "
    "C 830 461 828 461 826 457 C 820 464 810 485 805 497 "
    "C 805 503 801 506 797 505 C 791 505 789 500 789 494 "
    "C 792 480 803 457 817 441 C 814 442 810 447 808 448 "
    "C 804 447 802 442 800 440 C 799 437 800 436 805 433 "
    "C 805 427 803 421 804 415 C 802 408 807 399 814 393 "
    "C 810 380 809 360 809 346 C 809 330 811 325 815 324 Z"
)
PINKGROUP = [
    (
        "Pinkzijde · los ondereind",
        "M 784 509 L 784 470 C 808 449 813 441 820 436 C 821 432 822 429 824 427 C 825 429 828 433 830 436 C 824 441 823 446 822 451 L 827 455 L 831 457 L 819 509 Z",
    ),
    (
        "Pinkzijde · veter over het logo",
        "M 798 312 L 842 314 L 840 402 C 829 394 824 392 821 392 C 819 391 814 392 809 396 L 797 403 Z",
    ),
    ("Pinkzijde · knoop bij het logo", None),
]
THUMBGROUP = [
    (
        "Duimzijde · lange schuine veter",
        "M 387 448 C 392 444 399 447 400 454 C 390 480 381 510 368 540 C 396 577 427 640 448 677 L 447 684 L 424 685 C 399 644 369 587 346 549 C 344 546 346 539 348 534 C 358 505 368 470 381 452 Z",
    ),
    (
        "Duimzijde · overslag op de knoop",
        "M 312 507 C 316 498 329 497 334 502 L 336 505 C 339 500 345 495 350 495 L 355 502 L 342 516 C 348 513 353 515 358 522 L 351 546 C 343 542 328 542 317 534 L 310 527 Z",
    ),
    (
        "Duimzijde · vrij boveneind",
        "M 248 374 L 278 362 C 306 406 325 459 340 508 L 334 521 L 308 519 C 301 478 271 406 248 391 Z",
    ),
]
GROUPS = {
    "back": [((201, 777), POLSGROUP), ((434, 835), DORSAL_X)],
    "pinky": [((817, 347), PINKGROUP)],
    "thumb": [((281, 410), THUMBGROUP)],
}

# Only infer an overlap where it is visible entering and leaving the crossing.
UNDER = {
    "back": [
        (
            DORSAL_X[0][0],
            DORSAL_X[1][0],
            DORSAL_UNDER,
        ),
        (
            POLSGROUP[0][0],
            POLSGROUP[1][0],
            "M 194 764 L 207 761 C 210 771 214 777 219 786 L 206 790 C 200 783 197 776 194 772 Z",
        ),
    ],
    "pinky": [
        (
            PINKGROUP[2][0],
            PINKGROUP[1][0],
            "M 810 383 L 827 383 C 828 394 829 403 826 409 L 811 414 C 815 403 813 393 810 383 Z",
        ),
        (
            PINKGROUP[0][0],
            PINKGROUP[2][0],
            "M 807 430 L 827 424 L 832 440 L 820 452 L 808 452 L 804 447 Z",
        ),
    ],
    "thumb": [
        (
            THUMBGROUP[1][0],
            THUMBGROUP[2][0],
            "M 311 491 L 330 488 L 342 523 L 332 532 L 317 527 Z",
        ),
        (
            THUMBGROUP[0][0],
            THUMBGROUP[1][0],
            "M 338 514 C 345 511 354 514 363 518 L 371 528 L 367 540 L 353 546 L 336 535 Z",
        ),
    ],
}
