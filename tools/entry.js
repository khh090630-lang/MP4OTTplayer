import { TelegramClient } from '../gramjs/gramjs/client/TelegramClient';
import { StringSession } from '../gramjs/gramjs/sessions/StringSession';
import { Api } from '../gramjs/gramjs/tl';
import { Logger, LogLevel } from '../gramjs/gramjs/extensions/Logger';
import * as utils from '../gramjs/gramjs/Utils';
import bigInt from 'big-integer';
import { Buffer } from 'buffer';
globalThis.TG = { bytes: u => Buffer.from(u), TelegramClient, StringSession, Api, Logger, LogLevel, utils, bigInt };
