import {
  loadFixture,
} from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { expect } from "chai";
import hre from "hardhat";

describe("Harystyles Token and SaveAsset Contracts", function () {
  
  async function deployContractsFixture() {
    // Get signers
    const [owner, user1, user2] = await hre.ethers.getSigners();

    // Token parameters
    const tokenName = "Harystyles";
    const tokenSymbol = "HST";
    const initialSupply = hre.ethers.parseEther("3000000"); // 3 million tokens

    // Deploy ERC20 contract
    const ERC20 = await hre.ethers.getContractFactory("ERC20");
    const erc20Token = await ERC20.deploy(tokenName, tokenSymbol, initialSupply);

    // Deploy SaveAsset contract with ERC20 token address
    const SaveAsset = await hre.ethers.getContractFactory("SaveAsset");
    const saveAsset = await SaveAsset.deploy(await erc20Token.getAddress());

    return { erc20Token, saveAsset, owner, user1, user2, tokenName, tokenSymbol, initialSupply };
  }

  describe("ERC20 Token Tests", function () {
    
    describe("Core Token Information", function () {
      it("Should return correct token name", async function () {
        const { erc20Token, tokenName } = await loadFixture(deployContractsFixture);
        expect(await erc20Token.name()).to.equal(tokenName);
      });

      it("Should return correct token symbol", async function () {
        const { erc20Token, tokenSymbol } = await loadFixture(deployContractsFixture);
        expect(await erc20Token.symbol()).to.equal(tokenSymbol);
      });

      it("Should return correct decimals", async function () {
        const { erc20Token } = await loadFixture(deployContractsFixture);
        expect(await erc20Token.decimals()).to.equal(18);
      });

      it("Should return correct total supply", async function () {
        const { erc20Token, initialSupply } = await loadFixture(deployContractsFixture);
        expect(await erc20Token.totalSupply()).to.equal(initialSupply);
      });

      it("Should assign initial supply to owner", async function () {
        const { erc20Token, owner, initialSupply } = await loadFixture(deployContractsFixture);
        expect(await erc20Token.balanceOf(owner.address)).to.equal(initialSupply);
      });
    });

    describe("Token Transfer Functions", function () {
      it("Should transfer tokens between accounts", async function () {
        const { erc20Token, owner, user1 } = await loadFixture(deployContractsFixture);
        const transferAmount = hre.ethers.parseEther("100");

        await expect(erc20Token.transfer(user1.address, transferAmount))
          .to.emit(erc20Token, "Transfer")
          .withArgs(owner.address, user1.address, transferAmount);

        expect(await erc20Token.balanceOf(user1.address)).to.equal(transferAmount);
      });

      it("Should fail transfer with insufficient funds", async function () {
        const { erc20Token, user1, user2 } = await loadFixture(deployContractsFixture);
        const transferAmount = hre.ethers.parseEther("100");

        await expect(erc20Token.connect(user1).transfer(user2.address, transferAmount))
          .to.be.revertedWith("Insufficient funds");
      });

      it("Should approve and transferFrom tokens", async function () {
        const { erc20Token, owner, user1, user2 } = await loadFixture(deployContractsFixture);
        const approveAmount = hre.ethers.parseEther("100");
        const transferAmount = hre.ethers.parseEther("50");

        // Owner approves user1 to spend tokens
        await erc20Token.approve(user1.address, approveAmount);
        expect(await erc20Token.allowance(owner.address, user1.address)).to.equal(approveAmount);

        // User1 transfers tokens from owner to user2
        await erc20Token.connect(user1).transferFrom(owner.address, user2.address, transferAmount);
        expect(await erc20Token.balanceOf(user2.address)).to.equal(transferAmount);
        expect(await erc20Token.allowance(owner.address, user1.address)).to.equal(approveAmount - transferAmount);
      });
    });
  });

  describe("SaveAsset Contract Tests", function () {
    
    describe("ETH Deposit and Withdrawal", function () {
      it("Should deposit ETH and update balance", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const depositAmount = hre.ethers.parseEther("1");

        await expect(saveAsset.connect(user1).deposit({ value: depositAmount }))
          .to.emit(saveAsset, "DepositSuccessful")
          .withArgs(user1.address, depositAmount);

        expect(await saveAsset.connect(user1).getUserSavings()).to.equal(depositAmount);
        expect(await saveAsset.getContractBalance()).to.equal(depositAmount);
      });

      it("Should fail deposit with zero value", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);

        await expect(saveAsset.connect(user1).deposit({ value: 0 }))
          .to.be.revertedWith("Can't deposit zero value");
      });

      it("Should withdraw ETH and update balances", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const depositAmount = hre.ethers.parseEther("2");
        const withdrawAmount = hre.ethers.parseEther("1");

        // First deposit
        await saveAsset.connect(user1).deposit({ value: depositAmount });

        // Then withdraw
        await expect(saveAsset.connect(user1).withdraw(withdrawAmount))
          .to.emit(saveAsset, "WithdrawalSuccessful")
          .withArgs(user1.address, withdrawAmount, "0x");

        expect(await saveAsset.connect(user1).getUserSavings()).to.equal(depositAmount - withdrawAmount);
      });

      it("Should fail withdrawal with insufficient funds", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const withdrawAmount = hre.ethers.parseEther("1");

        await expect(saveAsset.connect(user1).withdraw(withdrawAmount))
          .to.be.revertedWith("Insufficient funds");
      });

      it("Should handle multiple deposits and withdrawals correctly", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const deposit1 = hre.ethers.parseEther("1");
        const deposit2 = hre.ethers.parseEther("0.5");
        const withdraw1 = hre.ethers.parseEther("0.3");

        await saveAsset.connect(user1).deposit({ value: deposit1 });
        await saveAsset.connect(user1).deposit({ value: deposit2 });
        await saveAsset.connect(user1).withdraw(withdraw1);

        const expectedBalance = deposit1 + deposit2 - withdraw1;
        expect(await saveAsset.connect(user1).getUserSavings()).to.equal(expectedBalance);
      });
    });

    describe("ERC20 Deposit and Withdrawal", function () {
      it("Should deposit ERC20 tokens and update balance", async function () {
        const { erc20Token, saveAsset, owner, user1 } = await loadFixture(deployContractsFixture);
        const transferAmount = hre.ethers.parseEther("100");
        const depositAmount = hre.ethers.parseEther("50");

        // Transfer tokens to user1 and approve saveAsset
        await erc20Token.transfer(user1.address, transferAmount);
        await erc20Token.connect(user1).approve(await saveAsset.getAddress(), depositAmount);

        await expect(saveAsset.connect(user1).depositERC20(depositAmount))
          .to.emit(saveAsset, "DepositSuccessful")
          .withArgs(user1.address, depositAmount);

        expect(await saveAsset.connect(user1).getErc20SavingsBalance()).to.equal(depositAmount);
        expect(await erc20Token.balanceOf(await saveAsset.getAddress())).to.equal(depositAmount);
      });

      it("Should fail ERC20 deposit with zero value", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);

        await expect(saveAsset.connect(user1).depositERC20(0))
          .to.be.revertedWith("Can't send zero value");
      });

      it("Should fail ERC20 deposit with insufficient balance", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const depositAmount = hre.ethers.parseEther("100");

        await expect(saveAsset.connect(user1).depositERC20(depositAmount))
          .to.be.revertedWith("Insufficient funds");
      });

      it("Should withdraw ERC20 tokens and update balances", async function () {
        const { erc20Token, saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const transferAmount = hre.ethers.parseEther("100");
        const depositAmount = hre.ethers.parseEther("80");
        const withdrawAmount = hre.ethers.parseEther("30");

        // Setup: transfer tokens and deposit
        await erc20Token.transfer(user1.address, transferAmount);
        await erc20Token.connect(user1).approve(await saveAsset.getAddress(), depositAmount);
        await saveAsset.connect(user1).depositERC20(depositAmount);

        const initialUserBalance = await erc20Token.balanceOf(user1.address);

        // Withdraw tokens
        await expect(saveAsset.connect(user1).withdrawERC20(withdrawAmount))
          .to.emit(saveAsset, "WithdrawalSuccessful")
          .withArgs(user1.address, withdrawAmount, "0x");

        expect(await saveAsset.connect(user1).getErc20SavingsBalance()).to.equal(depositAmount - withdrawAmount);
        expect(await erc20Token.balanceOf(user1.address)).to.equal(initialUserBalance + withdrawAmount);
      });

      it("Should fail ERC20 withdrawal with insufficient savings", async function () {
        const { saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const withdrawAmount = hre.ethers.parseEther("50");

        await expect(saveAsset.connect(user1).withdrawERC20(withdrawAmount))
          .to.be.revertedWith("Not enough savings");
      });

      it("Should handle multiple users with separate ERC20 balances", async function () {
        const { erc20Token, saveAsset, user1, user2 } = await loadFixture(deployContractsFixture);
        const transferAmount = hre.ethers.parseEther("100");
        const deposit1 = hre.ethers.parseEther("30");
        const deposit2 = hre.ethers.parseEther("50");

        // Setup for both users
        await erc20Token.transfer(user1.address, transferAmount);
        await erc20Token.transfer(user2.address, transferAmount);
        await erc20Token.connect(user1).approve(await saveAsset.getAddress(), deposit1);
        await erc20Token.connect(user2).approve(await saveAsset.getAddress(), deposit2);

        // Both users deposit
        await saveAsset.connect(user1).depositERC20(deposit1);
        await saveAsset.connect(user2).depositERC20(deposit2);

        // Check individual balances
        expect(await saveAsset.connect(user1).getErc20SavingsBalance()).to.equal(deposit1);
        expect(await saveAsset.connect(user2).getErc20SavingsBalance()).to.equal(deposit2);
        expect(await erc20Token.balanceOf(await saveAsset.getAddress())).to.equal(deposit1 + deposit2);
      });
    });

    describe("Combined ETH and ERC20 Operations", function () {
      it("Should handle ETH and ERC20 deposits/withdrawals independently", async function () {
        const { erc20Token, saveAsset, user1 } = await loadFixture(deployContractsFixture);
        const ethDeposit = hre.ethers.parseEther("1");
        const erc20Transfer = hre.ethers.parseEther("100");
        const erc20Deposit = hre.ethers.parseEther("50");

        // ETH deposit
        await saveAsset.connect(user1).deposit({ value: ethDeposit });

        // ERC20 setup and deposit
        await erc20Token.transfer(user1.address, erc20Transfer);
        await erc20Token.connect(user1).approve(await saveAsset.getAddress(), erc20Deposit);
        await saveAsset.connect(user1).depositERC20(erc20Deposit);

        // Verify both balances are maintained separately
        expect(await saveAsset.connect(user1).getUserSavings()).to.equal(ethDeposit);
        expect(await saveAsset.connect(user1).getErc20SavingsBalance()).to.equal(erc20Deposit);
      });
    });

    describe("Contract Balance Views", function () {
      it("Should return correct contract balances", async function () {
        const { erc20Token, saveAsset, user1, user2 } = await loadFixture(deployContractsFixture);
        const ethDeposit1 = hre.ethers.parseEther("1");
        const ethDeposit2 = hre.ethers.parseEther("0.5");

        await saveAsset.connect(user1).deposit({ value: ethDeposit1 });
        await saveAsset.connect(user2).deposit({ value: ethDeposit2 });

        expect(await saveAsset.getContractBalance()).to.equal(ethDeposit1 + ethDeposit2);
      });
    });
  });
});
