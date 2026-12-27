// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Alphabet: 26 letters, 26 artists, one set at a time.
/// @notice Claim a letter for 30 minutes, draw it, submit it. No tokens, no payments.
contract Alphabet {
    struct Glyph { address artist; string cid; string name; uint64 at; }
    struct Claim { address by; uint64 until; }
    struct Hold { uint256 set; uint8 letter; }

    uint8 public constant LETTERS = 26;
    uint64 public constant CLAIM_TIME = 30 minutes;
    uint256 private constant MAX_CID = 100;
    /// @dev 24 characters of up to 4 bytes each; the site enforces the character count.
    uint256 private constant MAX_NAME = 96;

    address public immutable curator;
    /// @notice The set being drawn right now. Sets are numbered from 1.
    uint256 public current = 1;

    mapping(uint256 => mapping(uint8 => Glyph)) public glyphs;
    mapping(uint256 => mapping(uint8 => Claim)) public claims;
    mapping(uint256 => uint8) public filled;
    mapping(uint256 => mapping(address => bool)) public drew;
    /// @dev Last letter a wallet claimed, so one wallet cannot hold several slots at once.
    mapping(address => Hold) private holds;

    event Claimed(uint256 indexed set, uint8 indexed letter, address indexed by, uint64 until);
    event Drawn(uint256 indexed set, uint8 indexed letter, address indexed artist, string cid);
    event Completed(uint256 indexed set);
    event Reopened(uint256 indexed set, uint8 indexed letter, string cid);

    error BadLetter();
    error SlotTaken();
    error SlotClaimed(uint64 until);
    error AlreadyDrew();
    error AlreadyHolding(uint8 letter);
    error NotCurrentSet();
    error NotYourClaim();
    error BadText();
    error NotCurator();
    error SlotEmpty();

    constructor() {
        curator = msg.sender;
    }

    function claim(uint8 letter) external {
        if (letter >= LETTERS) revert BadLetter();
        uint256 set = current;
        if (glyphs[set][letter].artist != address(0)) revert SlotTaken();
        if (drew[set][msg.sender]) revert AlreadyDrew();

        Claim storage c = claims[set][letter];
        if (c.until > block.timestamp) revert SlotClaimed(c.until);

        Hold memory h = holds[msg.sender];
        if (h.set == set) {
            Claim storage held = claims[set][h.letter];
            if (held.by == msg.sender && held.until > block.timestamp) revert AlreadyHolding(h.letter);
        }

        uint64 until = uint64(block.timestamp) + CLAIM_TIME;
        claims[set][letter] = Claim(msg.sender, until);
        holds[msg.sender] = Hold(set, letter);
        emit Claimed(set, letter, msg.sender, until);
    }

    function submit(uint256 set, uint8 letter, string calldata cid, string calldata name) external {
        if (set != current) revert NotCurrentSet();
        if (letter >= LETTERS) revert BadLetter();
        Claim memory c = claims[set][letter];
        if (c.by != msg.sender || c.until <= block.timestamp) revert NotYourClaim();
        if (bytes(cid).length == 0 || bytes(cid).length > MAX_CID || bytes(name).length > MAX_NAME) revert BadText();

        // A live claim implies an empty slot and a wallet that has not drawn: claim() checks
        // both, and submitting deletes the claim.
        glyphs[set][letter] = Glyph(msg.sender, cid, name, uint64(block.timestamp));
        delete claims[set][letter];
        drew[set][msg.sender] = true;
        uint8 n = ++filled[set];
        emit Drawn(set, letter, msg.sender, cid);

        if (n == LETTERS) {
            current = set + 1;
            emit Completed(set);
        }
    }

    /// @notice Curator only, current set only. The old CID stays in the event history.
    function reopen(uint256 set, uint8 letter) external {
        if (msg.sender != curator) revert NotCurator();
        if (set != current) revert NotCurrentSet();
        Glyph memory g = glyphs[set][letter];
        if (g.artist == address(0)) revert SlotEmpty();
        delete glyphs[set][letter];
        drew[set][g.artist] = false;
        filled[set]--;
        emit Reopened(set, letter, g.cid);
    }

    function getSet(uint256 set) external view returns (Glyph[26] memory g, Claim[26] memory c) {
        for (uint8 i = 0; i < LETTERS; i++) {
            g[i] = glyphs[set][i];
            c[i] = claims[set][i];
        }
    }
}
