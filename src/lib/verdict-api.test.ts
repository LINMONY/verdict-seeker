import assert from 'node:assert/strict'
import test from 'node:test'
import { extractSolanaMintFromQrOrText, formatUsdPrice } from './verdict-api'

test('extracts raw Base58 mint', () => {
  assert.equal(
    extractSolanaMintFromQrOrText('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'),
    'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  )
})

test('extracts mint from Solscan, Jupiter, and Solana Pay URIs', () => {
  assert.equal(
    extractSolanaMintFromQrOrText('https://solscan.io/token/SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'),
    'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
  )
  assert.equal(
    extractSolanaMintFromQrOrText(
      'https://jup.ag/swap/So11111111111111111111111111111111111111112-Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    ),
    'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
  )
  assert.equal(
    extractSolanaMintFromQrOrText(
      'solana:7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU?spl-token=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    ),
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  )
})

test('formats microcap and large USD prices crisply', () => {
  assert.equal(formatUsdPrice(126.9214), '$126.92')
  assert.equal(formatUsdPrice(0.1926), '$0.1926')
  assert.equal(formatUsdPrice(0.000142), '$0.000142')
})

test('extracts mint from Pump.fun and rejects plain text', () => {
  assert.equal(
    extractSolanaMintFromQrOrText('https://pump.fun/coin/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'),
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  )
  assert.equal(extractSolanaMintFromQrOrText('hello world'), null)
})
